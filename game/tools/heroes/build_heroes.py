"""Build Phaser atlases, animation metadata and the offline art gallery data."""
import json, os, re, sys
from pathlib import Path
from shutil import copyfile
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import heroes as H
from chest_heroes import CHEST
from portrait_trim import engrave
from hero_rig import render, gear, merge, box, plate_arc, FRAME, ANCHOR, YAW

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PUBLISH = ROOT / 'public/assets/hero-anims'
DEFAULT = ROOT / 'game/public/assets/heroes'
ROSTER = H.HEROES + CHEST
FPS = 10
LOOP = {a: a in ('idle','move') for a in H.ANIMS}


def design():
    """Read the stats and Thai copy from the design tables."""
    cards = {}
    for line in (ROOT / 'docs/hero-design.md').read_text(encoding='utf-8').splitlines():
        if not re.match(r'^\| \d+ \| \[', line):
            continue
        hid, link, role, cost, hp, attack, speed, power, skill = map(str.strip, line.strip('|').split('|'))
        rarity, _, role = role.rpartition(' · ')
        damage, interval, reach = re.findall(r'\d+(?:\.\d+)?', attack)
        _, title, effect = skill.split('**')
        cards[int(hid)] = dict(name=link[1:link.index(']')], role=role, rarity=rarity or 'Starter',
                               cost=int(cost), hp=int(hp), speed=int(speed), damage=int(damage),
                               interval=float(interval), range=int(reach), charge=int(power),
                               skill=title, effect=effect.strip())
    if set(cards) != set(range(16)):
        raise ValueError('Expected hero IDs 0..15 in docs/hero-design.md')
    return cards


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')


def pack(images, width=1024, pad=2):
    """Shelf packer. images: {name: PIL image}. Returns sheet and {name: (x, y, w, h)}."""
    order = sorted(images, key=lambda k: -images[k].height)
    x = y = shelf = 0; pos = {}
    for k in order:
        w, h = images[k].size
        if x + w + pad > width: x = 0; y += shelf + pad; shelf = 0
        pos[k] = (x, y, w, h); x += w + pad; shelf = max(shelf, h)
    hgt = y + shelf
    hgt = 1 << (hgt - 1).bit_length()
    sheet = Image.new('RGBA', (width, hgt), (0, 0, 0, 0))
    for k, (x, y, w, h) in pos.items(): sheet.paste(images[k], (x, y))
    return sheet, pos


def atlas_json(png, size, pos, src, pivots):
    frames = {}
    for k, (x, y, w, h) in pos.items():
        ox, oy, sw, sh = src[k]
        px, py = pivots[k]
        frames[k] = {'frame': {'x': x, 'y': y, 'w': w, 'h': h}, 'rotated': False, 'trimmed': True,
                     'spriteSourceSize': {'x': ox, 'y': oy, 'w': w, 'h': h}, 'sourceSize': {'w': sw, 'h': sh},
                     'pivot': {'x': px, 'y': py}, 'anchor': {'x': px, 'y': py}}
    return {'frames': frames, 'meta': {'app': 'brass-hours tools/heroes/build_heroes.py', 'image': png,
                                      'format': 'RGBA8888', 'size': {'w': size[0], 'h': size[1]}, 'scale': '1'}}


def quantize(im):
    """256-colour palette PNG: about 5x smaller, no visible change at game size."""
    return im.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)


def trim(im):
    bb = im.getbbox() or (0, 0, 1, 1)
    return im.crop(bb), bb



def battle_frames(key, rig, pose, src, piv):
    """Rotate the posed mesh in world space. West-facing views mirror the east frames."""
    result = {}
    for anim in ('idle', 'move', 'attack', 'down'):
        for i in range(H.ANIMS[anim]):
            mesh = rig.pose(pose(anim, i))
            for direction, yaw in [('N', 82), ('NE', 48), ('E', 0), ('S', -82)]:
                frame = f'{key}/{direction}/{anim}_{i}'
                view = mesh.xf(rot=(0, yaw - YAW, 0))
                image = render(view, size=156, anchor=(78, 119))
                cut, bb = trim(image)
                result[frame] = cut
                src[frame] = (bb[0], bb[1], 156, 156)
                piv[frame] = (.5, 119 / 156)
    return result


def battle_rig(hid, fn):
    rig, pose = fn()
    engrave(hid, rig)
    # The player's units are usually viewed from behind. Give each one a
    # readable steam core even when the face and front armour are occluded.
    mounts = {0: ('body', -.26, .035), 1: ('chest', -.269, .344),
              2: ('chest', -.091, .342), 3: ('chest', -.224, .205),
              4: ('body', -.389, .142), 5: ('body', -.273, .044),
              6: ('chest', -.136, .234), 7: ('body', -.208, 0),
              8: ('chest', -.243, .216), 9: ('body', -.263, .012),
              10: ('chest', -.394, .22), 11: ('head', -.213, .117)}
    if hid in mounts:
        from hero_rig import cyl
        bone, x, y = mounts[hid]
        for i, (radius, color) in enumerate([(.096, 'brass'), (.073, 'ink'), (.047, 'amber')]):
            rig.add(bone, cyl(radius, .032, (x-.021*i, y, 0), 'x', color, seg=10))
    return rig, pose


def build_heroes(out, keys):
    frames = {}; src = {}; piv = {}; table = {}; rows = {}
    cards = design()
    if out == DEFAULT:
        PUBLISH.mkdir(parents=True, exist_ok=True)
    for hid, key, fn, ref in ROSTER:
        if keys and key not in keys:
            continue
        rig, pose = battle_rig(hid, fn)
        anims = {}
        for anim, n in H.ANIMS.items():
            names = []
            for i in range(n):
                im = render(rig.pose(pose(anim, i)))
                rows.setdefault(key, []).append(im)
                name = f'{key}/{anim}_{i}'
                t, bb = trim(im)
                frames[name] = t; src[name] = (bb[0], bb[1], FRAME, FRAME)
                piv[name] = (round(ANCHOR[0] / FRAME, 4), round(ANCHOR[1] / FRAME, 4))
                names.append(name)
            a = {'frames': names, 'fps': FPS, 'loop': LOOP[anim]}
            if anim == 'ultimate':
                a.update(chargeFrames=4, releaseFrame=4, chargeSeconds=0.4,
                         note='play frames 0-3 during the 0.4 s cast, hold frame 3 until the sim fires, then play 4-7')
            anims[anim] = a
        table[key] = {'id': hid, 'reference': ref, 'card': cards[hid], 'frameSize': FRAME,
                      'portrait': f'portraits/hero_{hid}.webp', 'displaySize': FRAME // 2,
                      'anchor': list(ANCHOR), 'anims': anims}
        if out == DEFAULT:
            name = f'hero_{hid}'
            local = {f: frames[f] for a in anims.values() for f in a['frames']}
            if hid < 12:
                local.update(battle_frames(key, rig, pose, src, piv))
            single, pos = pack(local, width=1024 if hid < 12 else 512)
            quantize(single).save(PUBLISH / (name + '.png'), optimize=True)
            write_json(PUBLISH / (name + '.json'), atlas_json(name + '.png', single.size, pos, src, piv))
        print(key, 'done', flush=True)
    sheet, pos = pack(frames, width=2048 if len(rows) > 8 else 1024)
    quantize(sheet).save(out / 'heroes.png', optimize=True)
    write_json(out / 'heroes.json', atlas_json('heroes.png', sheet.size, pos, src, piv))
    meta = {'fps': FPS, 'facing': 'right (flipX for the rival side)', 'heroes': table}
    write_json(out / 'heroes_anims.json', meta)
    if out == DEFAULT:
        write_json(PUBLISH / 'heroes_anims.json', meta)
        cs = Image.new('RGBA', (FRAME * sum(H.ANIMS.values()), FRAME * len(rows)), (97, 83, 72, 255))
        for y, row in enumerate(rows.values()):
            for x, im in enumerate(row):
                cs.alpha_composite(im, (x * FRAME, y * FRAME))
        cs.convert('RGB').save(HERE / 'contact_sheet.png')
        return {'cards': list(cards[i] for i in range(16)), 'anchor': ANCHOR,
                'clips': H.ANIMS, 'frames': [[*pos[f], *src[f][:2]] for f in frames]}


def glow_dot(size, rgb, core=0.35):
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    c = size / 2
    for k in range(12, 0, -1):
        r = c * k / 12; a = int(255 * (1 - k / 12) ** 1.6)
        d.ellipse([c - r, c - r, c + r, c + r], fill=rgb + (a,))
    d.ellipse([c - c * core * 0.5, c - c * core * 0.5, c + c * core * 0.5, c + c * core * 0.5], fill=(255, 240, 200, 255))
    return im


def build_fx(out):
    fx = {}
    amber = (255, 145, 37)
    # gears rendered with the same camera/light as the heroes
    g = gear(0.12, 0.03, teeth=8, col='brass')
    fx['cog_bolt'] = render(g.xf(rot=(90, 0, 0)), shadow=0, size=48, anchor=(24, 24), scale=110)
    fx['cog_big'] = render(gear(0.2, 0.05, teeth=10, col='brass_hi').xf(rot=(90, 0, 0)), shadow=0, size=96, anchor=(48, 48), scale=110)
    for k in range(3):
        sh = merge(*[box(0.05, 0.015, 0.03, col='brass').xf(rot=(30 * k, 60 * k, 20 * k), t=(0.02 * k, 0, 0))])
        fx[f'cog_shard_{k}'] = render(sh, shadow=0, size=24, anchor=(12, 12), scale=160)
    # pressure shield: curved iron plate with brass rim and an amber seam
    pl = merge(plate_arc(0.3, 0.5, -60, 60, thick=0.03, col='iron'), plate_arc(0.33, 0.04, -60, 60, thick=0.02, c=(0, 0.25, 0), col='brass'),
               plate_arc(0.33, 0.04, -60, 60, thick=0.02, c=(0, -0.25, 0), col='brass'), plate_arc(0.335, 0.03, -8, 8, thick=0.01, col='amber'))
    fx['pressure_shield'] = render(pl.xf(t=(-0.3, 0, 0)), shadow=0, size=96, anchor=(64, 48), scale=105)
    # amber beam segment (stretch with setDisplaySize) and spark
    beam = Image.new('RGBA', (64, 16), (0, 0, 0, 0)); d = ImageDraw.Draw(beam)
    for k in range(8, 0, -1):
        a = int(255 * (1 - k / 8) ** 1.3); d.rectangle([0, 8 - k, 63, 8 + k], fill=amber + (a,))
    d.rectangle([0, 7, 63, 8], fill=(255, 236, 190, 255)); fx['amber_beam'] = beam
    fx['amber_spark'] = glow_dot(32, amber)
    fx['hit_spark'] = glow_dot(32, (237, 190, 115), core=0.5)
    # steam puffs
    for k, s in enumerate((24, 32, 40)):
        im = Image.new('RGBA', (s, s), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        rng = np.random.default_rng(k + 3)
        for _ in range(7):
            x, y = rng.uniform(s * 0.3, s * 0.7, 2); r = rng.uniform(s * 0.15, s * 0.28)
            d.ellipse([x - r, y - r, x + r, y + r], fill=(247, 220, 160, 90))
        fx[f'steam_{k}'] = im.filter(ImageFilter.GaussianBlur(1.5))
    # ground shock ring (ellipse, matches the lane's floor perspective)
    ring = Image.new('RGBA', (128, 48), (0, 0, 0, 0)); d = ImageDraw.Draw(ring)
    d.ellipse([4, 4, 124, 44], outline=(237, 190, 115, 220), width=4); d.ellipse([10, 9, 118, 39], outline=amber + (120,), width=2)
    fx['shock_ring'] = ring
    fx['slag'] = glow_dot(48, (255, 95, 19), core=.78)
    hook = Image.new('RGBA', (48, 48))
    d = ImageDraw.Draw(hook)
    d.arc((6, 6, 41, 41), -135, 130, fill='#EDBE73', width=7)
    d.polygon([(6, 12), (24, 5), (18, 21)], fill='#F7DCA0')
    fx['hook'] = hook
    wave = Image.new('RGBA', (96, 56))
    d = ImageDraw.Draw(wave)
    for x in (0, 17, 34):
        d.arc((x, 2, x+55, 54), -65, 65, fill=(247, 220, 160, 215), width=4)
    fx['wave'] = wave
    code = Image.new('RGBA', (48, 32))
    d = ImageDraw.Draw(code)
    for x in range(4, 46, 8):
        d.line((x, 4+x%3*4, x, 28-x%5*2), fill='#FF9125', width=4)
    fx['code'] = code
    frames = {}; src = {}; piv = {}
    for k, im in fx.items():
        t, bb = trim(im); frames[k] = t; src[k] = (bb[0], bb[1]) + im.size
        piv[k] = (0.5, 0.5) if k != 'amber_beam' else (0.0, 0.5)
    sheet, pos = pack(frames, width=256)
    sheet.save(out / 'hero_fx.png', optimize=True)
    write_json(out / 'hero_fx.json', atlas_json('hero_fx.png', sheet.size, pos, src, piv))
    return {k: [*pos[k], *src[k], *piv[k]] for k in frames}


if __name__ == '__main__':
    out = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT
    if set(sys.argv[2:]) - {row[1] for row in ROSTER}:
        sys.exit('Unknown hero key')
    if out == PUBLISH or (len(sys.argv) > 2 and out == DEFAULT):
        sys.exit('Use a scratch directory for test builds, or omit all arguments for a complete build.')
    out.mkdir(parents=True, exist_ok=True)
    data = build_heroes(out, sys.argv[2:])
    fx = build_fx(out)
    if out == DEFAULT:
        data['fx'] = fx
        (HERE / 'preview-data.js').write_text('const roster = ' + json.dumps(data, ensure_ascii=False) + ';\n',
                                              encoding='utf-8')
        for ext in ('png', 'json'):
            copyfile(out / ('hero_fx.' + ext), PUBLISH / ('hero_fx.' + ext))
