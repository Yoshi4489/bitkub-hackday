"""Rigid-part rig + flat-shaded software renderer for Brass Hours hero sprites.

Characters are kitbashed from parts of the Brass Hours OBJ models (Art/Models/ThaiDetective)
plus simple primitives. Every part is bound to one bone (rigid skinning), bones form a
hierarchy, and each animation frame sets bone rotations. Rendering uses an orthographic
3/4 side camera, one warm key light from upper-left, and a dark outline, like tools/render.py.

World space: Y up, the hero faces +X, its right side is +Z (the side nearest the camera).
"""
import math, os
import numpy as np


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


PAL = {
    'iron': hexc('#5A5860'), 'iron_dk': hexc('#38373D'), 'brass': hexc('#BB8546'),
    'brass_hi': hexc('#EDBE73'), 'amber': hexc('#FF9125'), 'ivory': hexc('#F7DCA0'),
    'wine': hexc('#622E24'), 'oak': hexc('#7A5A40'), 'ink': hexc('#1C1C21'),
    'glass': hexc('#A8977C'), 'sepia': hexc('#615348'),
}
GLOW = {'amber'}


# ---------------------------------------------------------------- meshes
class Mesh:
    def __init__(self, V, F, C, E):
        self.V = np.asarray(V, float); self.F = np.asarray(F, int)
        self.C = np.asarray(C, float); self.E = np.asarray(E, bool)

    def copy(self):
        return Mesh(self.V.copy(), self.F.copy(), self.C.copy(), self.E.copy())

    def xf(self, s=1.0, rot=(0, 0, 0), t=(0, 0, 0)):
        m = self.copy(); m.V = (m.V * np.asarray(s, float)) @ euler(*rot).T + np.asarray(t, float)
        return m

    def recolor(self, name):
        m = self.copy(); m.C[:] = PAL[name]; m.E[:] = name in GLOW
        return m


def merge(*ms):
    V = []; F = []; C = []; E = []; n = 0
    for m in ms:
        V.append(m.V); F.append(m.F + n); C.append(m.C); E.append(m.E); n += len(m.V)
    return Mesh(np.vstack(V), np.vstack(F), np.vstack(C), np.concatenate(E))


def _mk(V, F, col):
    F = np.asarray(F)
    return Mesh(V, F, np.tile(PAL[col], (len(F), 1)), np.full(len(F), col in GLOW))


def box(sx, sy, sz, c=(0, 0, 0), col='iron'):
    x, y, z = sx / 2, sy / 2, sz / 2
    V = np.array([[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
                  [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]) + c
    Q = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 3, 7, 4)]
    F = [t for a, b, cc, d in Q for t in ((a, b, cc), (a, cc, d))]
    return _mk(V, F, col)


def cyl(r, h, c=(0, 0, 0), axis='y', col='iron', seg=14, r2=None, caps=True):
    """Cylinder/cone along axis, centred on c."""
    r2 = r if r2 is None else r2
    a = np.linspace(0, 2 * math.pi, seg, endpoint=False)
    bot = np.stack([np.cos(a) * r, np.full(seg, -h / 2), np.sin(a) * r], 1)
    top = np.stack([np.cos(a) * r2, np.full(seg, h / 2), np.sin(a) * r2], 1)
    V = np.vstack([bot, top, [[0, -h / 2, 0], [0, h / 2, 0]]])
    F = []
    for i in range(seg):
        j = (i + 1) % seg
        F += [(i, j, seg + j), (i, seg + j, seg + i)]
        if caps: F += [(2 * seg, j, i), (2 * seg + 1, seg + i, seg + j)]
    if axis == 'x': V = V[:, [1, 0, 2]]
    elif axis == 'z': V = V[:, [0, 2, 1]]
    return _mk(V + c, F, col)


def ball(r, c=(0, 0, 0), col='iron', seg=10, sy=1.0):
    V = []; F = []
    rings = seg // 2
    for i in range(rings + 1):
        th = math.pi * i / rings
        for j in range(seg):
            ph = 2 * math.pi * j / seg
            V.append([r * math.sin(th) * math.cos(ph), r * sy * math.cos(th), r * math.sin(th) * math.sin(ph)])
    for i in range(rings):
        for j in range(seg):
            a = i * seg + j; b = i * seg + (j + 1) % seg
            F += [(a, b, b + seg), (a, b + seg, a + seg)]
    return _mk(np.array(V) + c, F, col)


def plate_arc(r, h, a0, a1, thick=0.03, c=(0, 0, 0), col='iron', seg=8):
    """Curved armour plate: a slice of a cylinder shell around Y."""
    a = np.linspace(math.radians(a0), math.radians(a1), seg)
    V = []
    for rr in (r, r + thick):
        for yy in (-h / 2, h / 2):
            for t in a: V.append([math.cos(t) * rr, yy, math.sin(t) * rr])
    V = np.array(V); F = []
    def idx(k, yi, i): return k * 2 * seg + yi * seg + i
    for i in range(seg - 1):
        for k in (0, 1):
            F += [(idx(k, 0, i), idx(k, 0, i + 1), idx(k, 1, i + 1)), (idx(k, 0, i), idx(k, 1, i + 1), idx(k, 1, i))]
        for yi in (0, 1):
            F += [(idx(0, yi, i), idx(0, yi, i + 1), idx(1, yi, i + 1)), (idx(0, yi, i), idx(1, yi, i + 1), idx(1, yi, i))]
    for i in (0, seg - 1):
        F += [(idx(0, 0, i), idx(1, 0, i), idx(1, 1, i)), (idx(0, 0, i), idx(1, 1, i), idx(0, 1, i))]
    return _mk(V + c, F, col)


def gear(r, thick, teeth=10, c=(0, 0, 0), axis='z', col='brass'):
    """Flat gear with square teeth, axis along Z by default."""
    parts = [cyl(r * 0.82, thick, axis='y', col=col, seg=teeth * 2), cyl(r * 0.25, thick * 1.6, axis='y', col='iron_dk', seg=8)]
    for i in range(teeth):
        t = 2 * math.pi * i / teeth
        parts.append(box(r * 0.3, thick, r * 0.22, col=col).xf(rot=(0, -math.degrees(t), 0), t=(math.cos(t) * r * 0.88, 0, math.sin(t) * r * 0.88)))
    g = merge(*parts)
    if axis == 'z': g = g.xf(rot=(90, 0, 0))
    elif axis == 'x': g = g.xf(rot=(0, 0, 90))
    return g.xf(t=c)


def helix(r, h, turns, wire, c=(0, 0, 0), col='brass', steps=28):
    parts = []
    for i in range(steps):
        t = 2 * math.pi * turns * i / steps
        parts.append(box(wire, wire, wire * 2.2, col=col).xf(rot=(0, -math.degrees(t), 0), t=(math.cos(t) * r, -h / 2 + h * i / steps, math.sin(t) * r)))
    return merge(*parts).xf(t=c)


# ---------------------------------------------------------------- source models
MAT_MAP = [('CastIron', 'iron'), ('TarnishedBrass', 'brass'), ('Ink', 'ink'), ('TimeAmberGlow', 'amber'),
           ('ClockfaceIvory', 'ivory'), ('OxbloodLeather', 'wine'), ('FumedOak', 'oak'), ('SepiaGlass', 'glass')]
_cache = {}


def load_parts(path):
    """OBJ -> list of parts, one per usemtl block (Brass Hours exports keep each primitive in its own block)."""
    if path in _cache: return _cache[path]
    V = []; parts = []; cur = None
    for line in open(path, errors='ignore'):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('usemtl'):
            name = line.split()[1]
            col = next((c for k, c in MAT_MAP if name.startswith(k)), 'iron')
            cur = [col, []]; parts.append(cur)
        elif line.startswith('f '):
            idx = [int(t.split('/')[0]) for t in line.split()[1:]]
            idx = [i - 1 if i > 0 else len(V) + i for i in idx]
            for k in range(1, len(idx) - 1): cur[1].append((idx[0], idx[k], idx[k + 1]))
    V = np.array(V)
    out = []
    for col, F in parts:
        F = np.array(F); u, inv = np.unique(F, return_inverse=True)
        out.append(_mk(V[u], inv.reshape(F.shape), col))
    _cache[path] = out
    return out


def piece(path, idxs):
    ps = load_parts(path)
    return merge(*[ps[i] for i in idxs])


def fit(m, center_bottom=False):
    """Move mesh so its bbox centre (or bottom centre) is at the origin."""
    lo, hi = m.V.min(0), m.V.max(0); c = (lo + hi) / 2
    if center_bottom: c[1] = lo[1]
    m = m.copy(); m.V -= c
    return m


# ---------------------------------------------------------------- rig
def euler(rx=0, ry=0, rz=0):
    x, y, z = map(math.radians, (rx, ry, rz))
    Rx = np.array([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]])
    Ry = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    Rz = np.array([[math.cos(z), -math.sin(z), 0], [math.sin(z), math.cos(z), 0], [0, 0, 1]])
    return Ry @ Rz @ Rx


class Rig:
    def __init__(self):
        self.bones = {}  # name -> (parent, offset)
        self.parts = []  # (bone, mesh)

    def bone(self, name, parent, offset):
        self.bones[name] = (parent, np.asarray(offset, float)); return name

    def add(self, bone, mesh):
        self.parts.append((bone, mesh))

    def pose(self, P):
        """P: bone -> dict(r=(rx,ry,rz), t=(dx,dy,dz), s=scale). Returns posed world mesh."""
        W = {}
        def world(b):
            if b in W: return W[b]
            parent, off = self.bones[b]
            p = P.get(b, {})
            R = euler(*p.get('r', (0, 0, 0))); t = off + np.asarray(p.get('t', (0, 0, 0)), float)
            s = np.asarray(p.get('s', 1.0), float)
            if parent is None: PR, Pt = np.eye(3), np.zeros(3)
            else: PR, Pt = world(parent)
            W[b] = (PR @ R @ np.diag(np.broadcast_to(s, 3)), Pt + PR @ t)
            return W[b]
        ms = []
        for b, m in self.parts:
            R, t = world(b); mm = m.copy(); mm.V = m.V @ R.T + t
            if b in P and 'col' in P[b]: mm = mm.recolor(P[b]['col'])
            if b in P and P[b].get('glow'):
                # charge glow: ivory dials, glass and amber light up, brass catches the light
                lit = np.zeros(len(mm.F), bool)
                for k in ('ivory', 'glass', 'amber'): lit |= np.all(np.isclose(mm.C, PAL[k], atol=0.02), 1)
                mm.E = mm.E | lit
                br = np.all(np.isclose(mm.C, PAL['brass'], atol=0.02), 1); mm.C[br] = PAL['brass_hi']
            ms.append(mm)
        m = merge(*ms)
        lo = m.V[:, 1].min()
        if lo < 0: m.V[:, 1] -= lo  # nothing sinks into the floor: crouches and falls rest on the ground
        return m


# ---------------------------------------------------------------- renderer
YAW, PITCH = -32.0, 24.0   # 3/4 side view: the hero faces screen-right and a little toward the camera
FRAME = 128                # px, 2x the ~64 px on-screen size
SCALE = 67.0               # leave room for Vesper's raised fists and ground slam
ANCHOR = (60, 109)         # ground point under the feet, identical in every frame
SS = 3


def cam():
    y, p = math.radians(YAW), math.radians(PITCH)
    Ry = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    Rx = np.array([[1, 0, 0], [0, math.cos(p), -math.sin(p)], [0, math.sin(p), math.cos(p)]])
    return Rx @ Ry


LIGHT = np.array([-0.55, 0.75, 0.55]); LIGHT /= np.linalg.norm(LIGHT)
RIM = np.array([0.7, 0.3, -0.5]); RIM /= np.linalg.norm(RIM)


def render(mesh, shadow=1.0, size=FRAME, anchor=ANCHOR, scale=SCALE, flash=0.0):
    from PIL import Image, ImageDraw, ImageFilter
    S = size * SS
    R = cam(); P = mesh.V @ R.T
    tri = P[mesh.F]
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); ln = np.linalg.norm(n, axis=1)
    keep = ln > 1e-12; n = n / (ln[:, None] + 1e-12)
    n[n[:, 2] < 0] *= -1
    diff = np.clip(n @ LIGHT, 0, 1)
    H = LIGHT + np.array([0, 0, 1]); H /= np.linalg.norm(H)
    spec = np.clip(n @ H, 0, 1) ** 20
    rim = np.clip(n @ RIM, 0, 1) ** 2
    base = mesh.C
    metal = (base[:, 0] > 0.55) & (base[:, 2] < 0.5)  # brass-ish gets stronger highlights
    col = base * (0.34 + 0.9 * diff[:, None]) + (0.22 + 0.35 * metal)[:, None] * spec[:, None] * (0.5 + base) + 0.12 * rim[:, None]
    col[mesh.E] = np.clip(mesh.C[mesh.E] * 0.6 + PAL['amber'] * 0.6 + 0.12, 0, 1)  # amber glow ignores shading
    if flash: col = col + (1 - col) * flash
    col = np.clip(col, 0, 1)
    ax, ay = anchor
    xy = np.empty(tri.shape[:2] + (2,))
    xy[..., 0] = (ax + tri[..., 0] * scale) * SS
    xy[..., 1] = (ay - tri[..., 1] * scale) * SS
    order = np.argsort(tri[..., 2].mean(1))
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0)); dr = ImageDraw.Draw(img)
    c8 = (col * 255).astype(np.uint8)
    for i in order:
        if not keep[i]: continue
        c = tuple(int(v) for v in c8[i]) + (255,)
        dr.polygon([tuple(q) for q in xy[i]], fill=c, outline=c)
    a = img.split()[3]
    grown = a.filter(ImageFilter.MaxFilter(2 * SS + 1))
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    if shadow > 0:
        # soft contact shadow under the hero, sized from its ground footprint
        lo, hi = mesh.V[:, [0, 2]].min(0), mesh.V[:, [0, 2]].max(0)
        w = max(0.3, min(0.75, (hi[0] - lo[0]))) * scale * SS * 0.5
        sh = Image.new('L', (S, S), 0); ImageDraw.Draw(sh).ellipse(
            [ax * SS - w, ay * SS - w * 0.28, ax * SS + w, ay * SS + w * 0.28], fill=int(110 * shadow))
        sh = sh.filter(ImageFilter.GaussianBlur(SS * 2))
        shimg = Image.new('RGBA', (S, S), (22, 22, 26, 0)); shimg.putalpha(sh)
        out.alpha_composite(shimg)
    ol = Image.new('RGBA', (S, S), (22, 22, 26, 0)); ol.putalpha(grown)
    out.alpha_composite(ol); out.alpha_composite(img)
    return out.resize((size, size), Image.LANCZOS)
