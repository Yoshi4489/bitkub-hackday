"""Build the 4 battle arena backgrounds from the Brass Hours district models (no AI images).

Each arena is one district kit from Art/Models/ThaiDetective/02_District, laid out as a room seen
from above at a 60 degree camera: floor tiles everywhere, a back wall at the top behind the rival
stall, props along the left and right edges and rugs between the lanes, so the three lanes stay clear.

Run:  python game/tools/arena/build_arenas.py [--draft]
Out:  public/assets/arena-renders/arena_<n>.jpg (720 x 1080, the size Battle.ts expects)
Needs numpy and Pillow.
"""
import math, random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

import objkit
from objkit import load, merge

OUT = objkit.ROOT / 'public' / 'assets' / 'arena-renders'
W, H = 720, 1080
PITCH = 60            # camera looks down at 60 degrees
PX = 60               # pixels per metre
ROOM_W = W / PX       # 12 m across
SIN, COS = math.sin(math.radians(PITCH)), math.cos(math.radians(PITCH))
EDGE = 1.55           # metres of free floor at each side, outside the outer lanes

# arena id -> (district folder, name shown in game)
ARENAS = [
    ('04_Horologists_Atelier', 'Gear Alley'),
    ('03_Tidal_Pumphouse', 'Canal Foundry'),
    ('01_Civic_Registry', 'Brass Quarter'),
    ('06_Exhibits_Vault', 'Grand Clockworks'),
]

WALLS = ('Window_Opening', 'Solid_Bay', 'Door_Opening', 'Passage_Arch', 'Counter_Opening')
SKIP = ('Floor', 'Corner_Return', 'Skylight', 'Spanning_Beam', 'Stair', 'Upper_Landing', 'Hinged_Leaf',
        'Window_Insert', 'Projecting_Sign', 'Luminaire', 'Pelmet', 'Swag', 'Partition', 'Guard', 'Pier') + WALLS


def kit(district):
    """Sort a district's models into the roles the layout needs."""
    d = objkit.MODELS / '02_District' / district
    k = {'floor': [], 'walls': [], 'pier': None, 'partition': None, 'rugs': [], 'big': [], 'small': []}
    for p in sorted(d.glob('*.obj')):
        rel = f'02_District/{district}/{p.name}'
        name = p.stem
        m = load(rel)
        w, h, dz = m.hi - m.lo
        if name.endswith('Field_Floor') or name.endswith('Service_Floor'): k['floor'].append(m.top_faces())
        elif any(name.endswith(s) for s in WALLS): k['walls'].append(m)
        elif name.endswith('End_Pier'): k['pier'] = m
        elif name.endswith('Low_Partition'): k['partition'] = m
        elif any(s in name for s in SKIP): continue
        elif h < 0.08 and max(w, dz) > 0.8: k['rugs'].append(m.top_faces(tol=0.03))          # runners and rugs lie flat
        elif h >= 0.45 and max(w, dz) >= 0.45 and len(m.F) < 14000: k['big'].append(m)
        elif h >= 0.25 and max(w, dz) >= 0.25: k['small'].append(m)
    return k


def floor_layer(k, depth):
    """Field floor in the play area, the district's service floor (with its grates) at the two edges."""
    tiles = []
    nx, nz = int(math.ceil(ROOM_W / 2)), int(math.ceil(depth / 2))
    field, service = k['floor'][0], k['floor'][-1]
    for i in range(nx):
        for j in range(nz):
            m = service if i in (0, nx - 1) else field
            tiles.append(m.place(i * 2 + 1, j * 2 + 1))
    return merge(tiles)


def fits(m, yaw, width):
    """Footprint across (x) after turning by yaw, in metres."""
    w, _, d = m.hi - m.lo
    return (d if yaw % 180 == 90 else w) <= width


def side_props(k, rng, z0, z1):
    """Props along both side strips, turned to face the middle, spaced down the room."""
    out = []
    for side in (0, 1):
        x = EDGE / 2 if side == 0 else ROOM_W - EDGE / 2
        z = z0
        pool = k['big'][:]
        rng.shuffle(pool)
        n = 0
        while z < z1 and pool:
            m = pool[n % len(pool)]; n += 1
            yaw = 90 if side == 0 else -90
            if not fits(m, yaw, EDGE - 0.1): yaw = 0
            if not fits(m, yaw, EDGE - 0.1): continue
            w, _, d = m.hi - m.lo
            along = w if yaw % 180 == 90 else d
            out.append(m.place(x, z + along / 2, yaw))
            z += along + rng.uniform(0.15, 0.45)
            if k['pier'] is not None and n % 3 == 0:
                out.append(k['pier'].place(0.25 if side == 0 else ROOM_W - 0.25, z))
                z += 0.6
    return out


def build(aid, draft=False):
    district, title = ARENAS[aid]
    rng = random.Random(1000 + aid)
    k = kit(district)
    ss = 1 if draft else 2
    # screen y = (Z * SIN - Y * COS) * PX + oy; the image top is the back wall at z = 0
    oy = 0.0
    depth = (H / PX) / SIN + 2   # floor reaches past the bottom edge
    back_z = 2.1                 # wall line: its face fills the top band behind the rival stall

    floor = floor_layer(k, depth)

    rugs = []
    if k['rugs']:
        # between the lanes, at the 4 diamond centres of the field (screen y ~ 400 and 690)
        for sx, sy in ((248, 400), (472, 400), (248, 690), (472, 690)):
            m = k['rugs'][len(rugs) % len(k['rugs'])]
            rugs.append(m.place(sx / PX, sy / PX / SIN, 90 if (m.hi - m.lo)[0] > 1.4 else 0, y=0.002))

    things = []
    x = 0.0
    walls = k['walls']
    i = 0
    while x < ROOM_W - 0.01:
        m = walls[i % len(walls)]; i += 1
        things.append(m.place(x + 1, back_z))
        x += 2
    things += side_props(k, rng, back_z + 1.2, depth - 1)
    if k['partition'] is not None:
        for j in range(6):
            things.append(k['partition'].place(j * 2 + 1, (H - 70) / PX / SIN + 0.4))

    img = Image.new('RGBA', (W * ss, H * ss), (40, 36, 34, 255))
    objkit.draw(img, [floor] + ([merge(rugs)] if rugs else []), PITCH, PX, (0, oy), ss)
    # props on their own layer, with a soft shadow cast down and to the right (light is upper left)
    top = Image.new('RGBA', img.size, (0, 0, 0, 0))
    objkit.draw(top, [merge(things)], PITCH, PX, (0, oy), ss)
    a = top.split()[3]
    sh = Image.new('RGBA', img.size, (18, 14, 12, 0))
    sh.putalpha(a.point(lambda v: v * 0.55).transform(a.size, Image.AFFINE, (1, 0, -7 * ss, 0, 1, -5 * ss)).filter(ImageFilter.GaussianBlur(5 * ss)))
    img.alpha_composite(sh)
    img.alpha_composite(top)
    img = img.resize((W, H), Image.LANCZOS).convert('RGB')
    # soft vignette so the lanes and units read over the floor
    yy, xx = np.mgrid[0:H, 0:W]
    v = 1 - 0.28 * (((xx - W / 2) / (W / 2)) ** 2) - 0.12 * (((yy - H / 2) / (H / 2)) ** 2)
    arr = (np.asarray(img, float) * v[..., None]).clip(0, 255).astype(np.uint8)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f'arena_{aid}.jpg'
    Image.fromarray(arr).save(path, quality=86)
    print(f'{path.relative_to(objkit.ROOT)}  {title} from {district}')


if __name__ == '__main__':
    draft = '--draft' in sys.argv
    ids = [int(a) for a in sys.argv[1:] if a.isdigit()] or range(len(ARENAS))
    for a in ids: build(a, draft)
