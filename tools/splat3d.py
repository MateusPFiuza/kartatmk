"""Corrida Atômika: renderizador de superfícies paramétricas para os sprites grandes dos personagens (numpy + Pillow).

Cada peça é uma superfície f(u, v) (esfera, torno, tubo, caixa, casco, pano, chapa recortada). A malha é avaliada bem
densa (menos de um subpixel por ponto) e projetada com z-buffer, como nos renderizadores de micropolígonos dos anos 90.
Luz principal com sombra projetada, oclusão de ambiente por mapas de profundidade, luz de recorte, brilho e uma rampa de
6 tons por material. A imagem sai em 4x e é reduzida por voto do material dominante: detalhes ficam nítidos, sem borrão.
Eixos: x direita, y para cima, z para trás (o kart anda para -z). 1 unidade ~ 1 px no sprite de corrida.
"""
import math

import numpy as np
from PIL import Image

SS = 4
TAU = 2 * math.pi


# ---------------------------------------------------------------- cores
def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=float)


def sat(c, k):
    """Aumenta a saturação mantendo o brilho."""
    g = (c * np.array([.30, .55, .15])).sum(-1, keepdims=True)
    return np.clip(g + (c - g) * k, 0, 255)


def ramp6(base, sh='#1c1040', hi='#fffae8', boost=1.22):
    """6 tons a partir da cor base: sombra puxa para o roxo, luz fica viva e só o último tom clareia de vez."""
    b, s, h = sat(rgb(base), boost), rgb(sh), rgb(hi)
    return np.clip(np.stack([b * .24 + s * .5, b * .48 + s * .3, b * .76 + s * .1, b, sat(b * .84 + h * .20, 1.25),
                             sat(b * .56 + h * .46, 1.15)]), 0, 255)


class Mat:
    """cor em 6 tons. gloss: força do brilho. glow: tom mínimo (luzes). prio: peso no voto da redução (detalhes finos)."""

    def __init__(self, tones, gloss=0.0, glow=0, prio=1.0, glass=0.0):
        self.tones = np.stack([rgb(t) for t in tones]) if isinstance(tones, (list, tuple)) else tones
        self.gloss, self.glow, self.prio, self.glass = gloss, glow, prio, glass


# ---------------------------------------------------------------- transformações 4x4
def T(x=0, y=0, z=0):
    m = np.eye(4)
    m[:3, 3] = (x, y, z)
    return m


def S(x, y=None, z=None):
    return np.diag([x, x if y is None else y, x if z is None else z, 1.0])


def RX(d):
    a = math.radians(d); c, s = math.cos(a), math.sin(a)
    m = np.eye(4); m[1:3, 1:3] = [[c, -s], [s, c]]
    return m


def RY(d):
    a = math.radians(d); c, s = math.cos(a), math.sin(a)
    m = np.eye(4); m[0, 0], m[0, 2], m[2, 0], m[2, 2] = c, s, -s, c
    return m


def RZ(d):
    a = math.radians(d); c, s = math.cos(a), math.sin(a)
    m = np.eye(4); m[:2, :2] = [[c, -s], [s, c]]
    return m


# ---------------------------------------------------------------- interpolação
def spline(keys, t):
    """Catmull-Rom limitada aos vizinhos (não passa do ponto). keys: (n, d); t em 0..1."""
    k = np.asarray(keys, dtype=float)
    n = len(k)
    x = np.clip(t, 0, 1) * (n - 1)
    i = np.clip(np.floor(x).astype(int), 0, n - 2)
    f = (x - i)[..., None]
    p0, p1, p2, p3 = k[np.maximum(i - 1, 0)], k[i], k[i + 1], k[np.minimum(i + 2, n - 1)]
    r = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)
    lo, hi = np.minimum(p1, p2), np.maximum(p1, p2)
    pad = (hi - lo) * 0.12
    return np.clip(r, lo - pad, hi + pad)


def linear(keys, t):
    k = np.asarray(keys, dtype=float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(k, axis=0), axis=1) + 1e-6)]
    d /= d[-1]
    return np.stack([np.interp(t, d, k[:, j]) for j in range(k.shape[1])], -1)


# ---------------------------------------------------------------- superfícies: devolvem f(U, V) -> (..., 3)
def ellipsoid(rx, ry=None, rz=None, u0=0, u1=1, v0=0, v1=1, e=1.0):
    ry = rx if ry is None else ry
    rz = rx if rz is None else rz

    def pw(c):
        return np.sign(c) * np.abs(c) ** e

    def f(U, V):
        a, b = (u0 + (u1 - u0) * U) * TAU, (0.004 + (v0 + (v1 - v0) * V) * 0.992) * math.pi
        sb = np.sin(b)
        return np.stack([rx * pw(np.sin(a)) * pw(sb), ry * pw(np.cos(b)), rz * pw(np.cos(a)) * pw(sb)], -1)
    return f


def lathe(profile, smooth=False, a0=0, a1=1):
    """Torno em volta de y. profile: [(raio, y), ...]."""
    def f(U, V):
        p = spline(profile, V) if smooth else linear(profile, V)
        a = (a0 + (a1 - a0) * U) * TAU
        r = np.maximum(p[..., 0], 0.01)
        return np.stack([r * np.sin(a), p[..., 1], r * np.cos(a)], -1)
    return f


def tube(path, radius, caps=True, flat=1.0):
    """Tubo por uma curva. radius: número ou lista ao longo do caminho."""
    path = np.asarray(path, dtype=float)
    rr = np.asarray([radius] * len(path) if np.isscalar(radius) else radius, dtype=float)[:, None]

    def f(U, V):
        t = V
        if caps:
            t = np.clip((V - 0.08) / 0.84, 0, 1)
        c = spline(path, t)
        d = spline(path, np.clip(t + 0.01, 0, 1)) - spline(path, np.clip(t - 0.01, 0, 1))
        d /= np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-9)
        up = np.where(np.abs(d[..., 1:2]) > 0.9, np.array([0, 0, 1.0]), np.array([0, 1.0, 0]))
        s = np.cross(d, up); s /= np.maximum(np.linalg.norm(s, axis=-1, keepdims=True), 1e-9)
        w = np.cross(s, d)
        r = spline(rr, np.interp(t, [0, 1], [0, 1]))[..., 0]
        if caps:
            k0, k1 = np.clip(1 - V / 0.08, 0, 1), np.clip((V - 0.92) / 0.08, 0, 1)
            c = c + d * (r * (np.sin(k1 * math.pi / 2) - np.sin(k0 * math.pi / 2)))[..., None]
            r = r * np.maximum(np.cos(np.maximum(k0, k1) * math.pi / 2), 0.02)
        a = U * TAU
        return c + s * (r * np.cos(a))[..., None] + w * (r * flat * np.sin(a))[..., None]
    return f


def loft(sections, n_caps=True):
    """Casco: sections = [(z, cx, cy, meia largura, meia altura, expoente)], seção superelíptica, pontas fechadas."""
    k = np.asarray(sections, dtype=float)

    def f(U, V):
        t = np.clip((V - 0.1) / 0.8, 0, 1)
        s = spline(k, t)
        c = np.minimum(np.clip(V / 0.1, 0, 1), np.clip((1 - V) / 0.1, 0, 1))
        c = np.maximum(np.sqrt(np.clip(1 - (1 - c) ** 2, 0, 1)), 0.01)
        a = U * TAU
        q = 2.0 / s[..., 5]
        ca, sa = np.cos(a), np.sin(a)
        x = s[..., 1] + s[..., 3] * c * np.sign(ca) * np.abs(ca) ** q
        y = s[..., 2] + s[..., 4] * c * np.sign(sa) * np.abs(sa) ** q
        return np.stack([x, y, s[..., 0]], -1)
    return f


def rbox_faces(bx, by, bz, r, deform=None):
    """Caixa de cantos arredondados: 6 superfícies."""
    b = np.array([bx, by, bz], dtype=float)
    r = min(r, bx, by, bz)
    out = []
    for ax in range(3):
        for sg in (-1, 1):
            i, j = (ax + 1) % 3, (ax + 2) % 3

            def f(U, V, ax=ax, sg=sg, i=i, j=j):
                q = np.zeros(U.shape + (3,))
                q[..., ax] = sg * b[ax]
                q[..., i] = (2 * U - 1) * b[i]
                q[..., j] = (2 * V - 1) * b[j]
                c = np.clip(q, -(b - r), b - r)
                n = q - c
                p = c + r * n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
                return deform(p) if deform else p
            out.append(f)
    return out


def plate_faces(poly, thick, puff=0.0, smooth=False, center=None):
    """Chapa recortada no plano xy (polígono visto do centro). puff > 0 deixa almofadada."""
    pts = np.asarray(poly, dtype=float)
    c = pts.mean(0) if center is None else np.asarray(center, dtype=float)
    loop = np.vstack([pts, pts[:1]])

    def edge(t):
        return spline(loop, t) if smooth else linear(loop, t)
    out = []
    for sg in (-1, 1):
        def f(U, V, sg=sg):
            r = 0.01 + 0.99 * V
            p = c + (edge(U) - c) * r[..., None]
            z = thick + puff * np.sqrt(np.clip(1 - r ** 2, 0, 1))
            return np.concatenate([p, (sg * z)[..., None]], -1)
        out.append(f)

    def side(U, V):
        return np.concatenate([edge(U), ((2 * V - 1) * thick)[..., None]], -1)
    out.append(side)
    return out


# ---------------------------------------------------------------- cena
class Scene:
    def __init__(self, mats, scale=1.0):
        self.names = list(mats)
        self.idx = {n: i for i, n in enumerate(self.names)}
        self.mats = [mats[n] for n in self.names]
        self.scale = scale
        self.step = 0.72 / (SS * scale)
        self.P, self.N, self.m = [], [], []
        self.stack = [np.eye(4)]
        self._maps = {}

    # pilha de transformações
    def push(self, *ms):
        m = self.stack[-1]
        for x in ms:
            m = m @ x
        self.stack.append(m)
        return self

    def pop(self):
        self.stack.pop()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.pop()

    def add(self, fn, mat, *ms, tex=None):
        """tex(U, V, P) -> lista/array de nomes de material (ou None/'' para furo)."""
        if isinstance(fn, list):
            for f in fn:
                self.add(f, mat, *ms, tex=tex)
            return
        M = self.stack[-1]
        for x in ms:
            M = M @ x
        n0 = 40
        u, v = np.meshgrid(np.linspace(0, 1, n0 + 1), np.linspace(0, 1, n0 + 1), indexing='ij')

        def ev(U, V):
            return fn(U, V) @ M[:3, :3].T + M[:3, 3]
        q = ev(u, v)
        lu = np.linalg.norm(np.diff(q, axis=0), axis=-1).max() * n0
        lv = np.linalg.norm(np.diff(q, axis=1), axis=-1).max() * n0
        nu, nv = (int(min(1600, max(6, math.ceil(x / self.step)))) for x in (lu, lv))
        U, V = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij')
        loc = fn(U, V)
        p = loc @ M[:3, :3].T + M[:3, 3]
        n = np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1))
        n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12)
        if tex is None:
            mm = np.full(U.shape, self.idx[mat], dtype=np.int16)
            keep = np.ones(U.shape, dtype=bool)
        else:
            names = tex(U, V, loc)
            mm = np.full(U.shape, self.idx[mat], dtype=np.int16)
            keep = np.ones(U.shape, dtype=bool)
            for cond, name in names:
                if name is None:
                    keep &= ~cond
                else:
                    mm[cond] = self.idx[name]
        self.P.append(p[keep]); self.N.append(n[keep]); self.m.append(mm[keep])

    def finish(self):
        self.P = np.concatenate(self.P); self.N = np.concatenate(self.N); self.m = np.concatenate(self.m)
        glass = np.array([m.glass > 0 for m in self.mats])
        self.isglass = glass[self.m]
        self.solid = self.P[~self.isglass]
        return self

    def shadow(self, d, res=0.55):
        """Mapa de profundidade visto da direção d (aponta para a luz)."""
        key = tuple(np.round(d, 4))
        if key in self._maps:
            return self._maps[key]
        d = np.asarray(d, dtype=float)
        a = np.array([0, 0, 1.0]) if abs(d[1]) > 0.8 else np.array([0, 1.0, 0])
        r = np.cross(a, d); r /= np.linalg.norm(r)
        w = np.cross(d, r)
        n = 420
        buf = np.full(n * n, -1e9)

        def ij(P):
            i = np.clip((P @ r / res + n / 2).astype(int), 0, n - 1)
            j = np.clip((P @ w / res + n / 2 - 40).astype(int), 0, n - 1)
            return i * n + j
        np.maximum.at(buf, ij(self.solid), self.solid @ d)

        def lit(P, bias=1.0):
            return (buf[ij(P)] < P @ d + bias).astype(float)
        self._maps[key] = lit
        return lit


AO_DIRS = []
for _k in range(18):
    _y = 0.12 + 0.86 * (_k + 0.5) / 18
    _a = _k * 2.39996
    AO_DIRS.append(np.array([math.sqrt(1 - _y * _y) * math.cos(_a), _y, math.sqrt(1 - _y * _y) * math.sin(_a)]))


def unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.linalg.norm(v)


KEY = unit((-0.55, 0.95, 0.62))
FILL = unit((0.75, 0.25, 0.7))
RIM = unit((0.75, 0.45, -0.75))


def shoot(sc, w, h, yaw=0.0, pitch=16.0, roll=0.0, dist=190.0, center=(0, 0, 0), base=None, ox=None, bright=1.0, line=4.0):
    """Renderiza e devolve (imagem RGBA w x h, alfa binário, sem contorno externo). base: linha onde encosta o ponto mais baixo."""
    M = (RZ(roll) @ RY(yaw))[:3, :3]
    p = math.radians(pitch)
    fwd = np.array([0, -math.sin(p), -math.cos(p)])
    up = np.array([0, math.cos(p), -math.sin(p)])
    W, H = w * SS, h * SS
    Q = (sc.P - np.asarray(center)) @ M.T
    dep = Q @ fwd
    k = sc.scale * SS * dist / (dist + dep)
    X = (w / 2 if ox is None else ox) * SS + Q[:, 0] * k
    Y = -(Q @ up) * k
    Y += ((h - 1 if base is None else base) * SS - 0.01) - Y.max()
    ix, iy = np.floor(X).astype(int), np.floor(Y).astype(int)
    ok = (ix >= 0) & (ix < W) & (iy >= 0) & (iy < H)
    clipped = int((~ok & ~sc.isglass).sum())

    def layer(sel):
        s = np.nonzero(ok & sel)[0]
        cell = iy[s] * W + ix[s]
        z = np.full(W * H, 1e9)
        np.minimum.at(z, cell, dep[s])
        win = np.full(W * H, -1)
        front = dep[s] <= z[cell]
        win[cell[front]] = s[front]
        return win, z

    def shade(ids):
        P, n = sc.P[ids], sc.N[ids].copy()
        nw = n @ M.T
        eye = -fwd
        flip = nw @ eye < 0
        n[flip] *= -1; nw[flip] *= -1
        off = P + n * 0.9
        ao = np.zeros(len(ids)); tot = np.zeros(len(ids))
        for d in AO_DIRS:
            c = np.clip(n @ d, 0, 1) + 0.12
            ao += c * sc.shadow(d)(off); tot += c
        ao /= tot
        kl = M.T @ KEY
        sh = sc.shadow(kl)
        jit = unit(np.cross(kl, (0, 0, 1.0))) * 0.6
        lit = (sh(off) + sh(off + jit) + sh(off - jit)) / 3
        dif = np.clip(nw @ KEY, 0, 1)
        inten = 0.10 + 0.40 * ao * (0.75 + 0.25 * nw[:, 1]) + 0.60 * dif * (0.12 + 0.88 * lit) + 0.10 * np.clip(nw @ FILL, 0, 1) * ao
        fres = 1 - np.clip(nw @ eye, 0, 1)
        inten += 0.42 * np.clip(nw @ RIM, 0, 1) * fres * ao
        inten = inten * bright
        half = unit(KEY + eye)
        spec = np.clip(nw @ half, 0, 1) ** 38 * lit
        half2 = unit(FILL + eye)
        spec = spec + 0.35 * np.clip(nw @ half2, 0, 1) ** 30 * ao
        m = sc.m[ids]
        gloss = np.array([q.gloss for q in sc.mats])[m]
        glow = np.array([q.glow for q in sc.mats])[m]
        lev = np.clip(np.digitize(inten, [0.27, 0.42, 0.58, 0.78, 0.98]), glow, 5)
        tones = np.stack([q.tones for q in sc.mats])
        col = tones[m, lev]
        s = np.where(spec * gloss > 0.42, 0.9, np.where(spec * gloss > 0.2, 0.4, 0.0))[:, None]
        return col * (1 - s) + 255 * s, m, n

    win, z = layer(~sc.isglass)
    hit = np.nonzero(win >= 0)[0]
    col = np.zeros((W * H, 3)); mat = np.full(W * H, -1)
    c, m, _ = shade(win[hit])
    col[hit] = c; mat[hit] = m
    if sc.isglass.any():
        gw, gz = layer(sc.isglass)
        g = np.nonzero((gw >= 0) & (gz < z))[0]
        if len(g):
            c, m, _ = shade(gw[g])
            a = np.array([q.glass for q in sc.mats])[m][:, None]
            behind = mat[g] >= 0
            col[g] = np.where(behind[:, None], col[g] * (1 - a) + c * a, c)
            mat[g] = np.where(behind, mat[g], m)
            z[g] = np.where(behind, z[g], gz[g])

    def blocks(a):
        a = a.reshape((H, W) + a.shape[1:])
        a = a.reshape((h, SS, w, SS) + a.shape[2:])
        return np.moveaxis(a, 2, 1).reshape((h * w, SS * SS) + a.shape[4:])
    bc, bm, bz = blocks(col), blocks(mat), blocks(z)
    prio = np.array([q.prio for q in sc.mats] + [0.0])
    wt = prio[bm]
    same = bm[:, :, None] == bm[:, None, :]
    score = (same * wt[:, None, :]).sum(2)
    best = np.argmax(score, 1)
    alpha = (bm >= 0).mean(1) >= 0.42
    g = same[np.arange(len(best)), best]
    colr = (bc * g[..., None]).sum(1) / np.maximum(g.sum(1), 1)[:, None]
    zz = np.where(alpha, np.where(g, bz, 0).sum(1) / np.maximum(g.sum(1), 1), 1e9).reshape(h, w)
    colr = colr.reshape(h, w, 3); alpha = alpha.reshape(h, w)
    # linha interna onde uma peça passa na frente de outra
    edge = np.zeros((h, w))
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        zn = np.roll(zz, (dy, dx), (0, 1)); an = np.roll(alpha, (dy, dx), (0, 1))
        j = np.where(an & alpha, zz - zn, 0)
        edge = np.maximum(edge, np.clip((j - line) / line, 0, 1))
    colr = colr * (1 - 0.62 * edge[..., None]) + np.array([18, 8, 34]) * 0.5 * edge[..., None]
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(np.round(colr), 0, 255); out[..., 3] = alpha * 255
    out[~alpha] = 0
    return Image.fromarray(out, 'RGBA'), clipped


def outline(img, color=(22, 14, 34)):
    a = np.array(img)
    s = a[..., 3] > 0
    n = np.zeros_like(s)
    n[1:] |= s[:-1]; n[:-1] |= s[1:]; n[:, 1:] |= s[:, :-1]; n[:, :-1] |= s[:, 1:]
    e = n & ~s
    a[e] = (*color, 255)
    for b in (a[:, 0], a[:, -1], a[0]):        # peça que encosta na borda do quadro também fecha o contorno
        b[b[:, 3] > 0] = (*color, 255)
    return Image.fromarray(a, 'RGBA')
