"""Load Brass Hours OBJ+MTL models (Art/Models/ThaiDetective) and render scenes with a flat-shaded
orthographic software renderer (numpy + Pillow). Reads Art/ only, never writes there.

World space: X right, Y up, Z toward the camera (down the screen)."""
import math, os
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
MODELS = ROOT / 'Art' / 'Models' / 'ThaiDetective'


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def load_mtl(path):
    mats = {}; cur = None
    if not path.exists(): return mats
    for line in open(path, errors='ignore'):
        p = line.split()
        if not p: continue
        if p[0] == 'newmtl': cur = p[1]; mats[cur] = {'Kd': np.array([0.6, 0.6, 0.6]), 'Ke': np.zeros(3)}
        elif p[0] in ('Kd', 'Ke') and cur: mats[cur][p[0]] = np.array([float(x) for x in p[1:4]])
    return mats


class Mesh:
    """Triangles with a linear diffuse colour and emission per face."""
    def __init__(self, V, F, Kd, Ke):
        self.V = np.asarray(V, float); self.F = np.asarray(F, int)
        self.Kd = np.asarray(Kd, float); self.Ke = np.asarray(Ke, float)

    @property
    def lo(self): return self.V.min(0)

    @property
    def hi(self): return self.V.max(0)

    def top_faces(self, tol=0.02):
        """Only the up-facing faces at the top of the mesh (a floor tile's walking surface)."""
        tri = self.V[self.F]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        ln = np.linalg.norm(n, axis=1) + 1e-12
        keep = (np.abs(n[:, 1]) / ln > 0.9) & (tri[:, :, 1].mean(1) > self.hi[1] - tol)
        return Mesh(self.V, self.F[keep], self.Kd[keep], self.Ke[keep])

    def place(self, x=0.0, z=0.0, yaw=0.0, s=1.0, y=None):
        """Copy with its footprint centred at (x, z), bottom on the ground (or at y), turned by yaw degrees."""
        lo, hi = self.lo, self.hi
        c = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
        a = math.radians(yaw)
        R = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
        V = ((self.V - c) * s) @ R.T + np.array([x, 0 if y is None else y, z])
        return Mesh(V, self.F, self.Kd, self.Ke)


_cache = {}


def load(rel):
    """Load a model by its path under Art/Models/ThaiDetective (e.g. '02_District/.../101_Field_Floor.obj')."""
    if rel in _cache: return _cache[rel]
    path = MODELS / rel
    mats = {}
    V = []; F = []; Kd = []; Ke = []; cur = None
    for line in open(path, errors='ignore'):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('mtllib'): mats.update(load_mtl(path.parent / line.split(None, 1)[1].strip()))
        elif line.startswith('usemtl'): cur = mats.get(line.split()[1], {'Kd': np.array([0.6] * 3), 'Ke': np.zeros(3)})
        elif line.startswith('f '):
            idx = [int(t.split('/')[0]) for t in line.split()[1:]]
            idx = [i - 1 if i > 0 else len(V) + i for i in idx]
            for k in range(1, len(idx) - 1):
                F.append((idx[0], idx[k], idx[k + 1])); Kd.append(cur['Kd']); Ke.append(cur['Ke'])
    m = Mesh(V, F, Kd, Ke)
    _cache[rel] = m
    return m


def merge(ms):
    V = []; F = []; Kd = []; Ke = []; n = 0
    for m in ms:
        V.append(m.V); F.append(m.F + n); Kd.append(m.Kd); Ke.append(m.Ke); n += len(m.V)
    return Mesh(np.vstack(V), np.vstack(F), np.vstack(Kd), np.vstack(Ke))


LIGHT = np.array([-0.5, 0.8, 0.35]); LIGHT /= np.linalg.norm(LIGHT)


def cam(pitch):
    """Rotation so the camera looks down at `pitch` degrees: screen x = X, screen y = down, depth = toward viewer."""
    p = math.radians(pitch)
    # view direction (from camera into scene) = (0, -sin p, -cos p)
    return np.array([[1, 0, 0],
                     [0, -math.cos(p), math.sin(p)],   # screen y (down) grows with Z, falls with Y
                     [0, math.sin(p), math.cos(p)]])   # depth: larger = nearer the camera


def shade(mesh, pitch, sat=1.35, warm=(1.0, 0.95, 0.86)):
    R = cam(pitch)
    tri = mesh.V[mesh.F]
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); ln = np.linalg.norm(n, axis=1)
    keep = ln > 1e-12; n = n / (ln[:, None] + 1e-12)
    view = R[2]  # toward the viewer in world space
    n[(n @ view) < 0] *= -1  # two-sided
    diff = np.clip(n @ LIGHT, 0, 1)
    H = LIGHT + view; H /= np.linalg.norm(H)
    spec = np.clip(n @ H, 0, 1) ** 24
    col = mesh.Kd * (0.42 + 0.75 * diff[:, None]) * np.array(warm) + 0.18 * spec[:, None] + mesh.Ke * 1.2
    col = srgb(col)
    g = col.mean(1, keepdims=True); col = np.clip(g + (col - g) * sat, 0, 1)
    return tri @ R.T, col, keep


def draw(img, layers, pitch, px_per_m, origin, ss):
    """Paint mesh layers in order; inside a layer triangles are sorted far to near (painter's algorithm)."""
    from PIL import ImageDraw
    dr = ImageDraw.Draw(img)
    ox, oy = origin
    for mesh in layers:
        P, col, keep = shade(mesh, pitch)
        xy = np.empty(P.shape[:2] + (2,))
        xy[..., 0] = (ox + P[..., 0] * px_per_m) * ss
        xy[..., 1] = (oy + P[..., 1] * px_per_m) * ss
        if mesh.hi[1] - mesh.lo[1] < 0.3:
            # flat layers (floors, rugs): lower surfaces first, so inlays sit on top of their base
            order = np.lexsort((P[..., 2].mean(1), mesh.V[mesh.F][..., 1].mean(1)))
        else:
            order = np.argsort(P[..., 2].mean(1))
        c8 = (col * 255).astype(np.uint8)
        for i in order:
            if not keep[i]: continue
            c = tuple(int(v) for v in c8[i]) + (255,)
            dr.polygon([tuple(q) for q in xy[i]], fill=c, outline=c)
