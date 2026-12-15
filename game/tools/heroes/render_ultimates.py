"""Render the ultimate of the 4 starter heroes in Blender as smooth preview clips (30 fps).

Uses the same rigs as the game atlas (heroes.py), so the poses match hero_<id>.png frame for frame.
The 8 ultimate poses (0-3 charge, 4-7 release) are keyed 3 frames apart and Blender eases between
them. Each hero's effect from docs/hero-assets-guide.md section 4 is built from simple emissive meshes.

Run:  blender -b -P game/tools/heroes/render_ultimates.py -- [ids] [--draft]
Out:  game/tools/heroes/ultimates/hero_<id>/####.png  (frames; join them into a clip with Pillow/ffmpeg)
Reads Art/ through heroes.py only. Writes nothing under Art/ or public/.
"""
import sys
from pathlib import Path
from math import radians, pi, sin, cos
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
from heroes import HEROES, ANIMS
from hero_rig import PAL, merge, euler

OUT = HERE / 'ultimates'
STEP = 3          # Blender frames between two atlas poses (atlas is 10 fps, clip is 30 fps)
LEAD = 8          # idle poses before the ultimate
TAIL = 4          # idle poses after it
METAL = {'iron': .8, 'iron_dk': .8, 'brass': .9, 'brass_hi': .95, 'ink': .3}


def material(name, rgb):
    """Principled metal/paint, plus an amber glow driven by the object's colour (keyed per pose)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Metallic'].default_value = METAL.get(name, 0.05)
    b.inputs['Roughness'].default_value = 0.38 if name in METAL else 0.6
    glow = nt.nodes.new('ShaderNodeObjectInfo')
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 1.6
    nt.links.new(glow.outputs['Color'], mul.inputs[0])
    b.inputs['Emission Color'].default_value = (1, .45, .08, 1)
    nt.links.new(mul.outputs[0], b.inputs['Emission Strength'])
    if name == 'amber':
        b.inputs['Emission Strength'].default_value = 1.6
        nt.links.remove(b.inputs['Emission Strength'].links[0])
    return m


def emissive(name, rgb, strength=8, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Emission Color'].default_value = (*rgb, 1)
    b.inputs['Emission Strength'].default_value = strength
    b.inputs['Alpha'].default_value = alpha
    if alpha < 1: m.surface_render_method = 'BLENDED'
    return m


def mesh_object(name, vertices, faces):
    data = bpy.data.meshes.new(name); data.from_pydata(vertices, [], faces); data.update()
    ob = bpy.data.objects.new(name, data); bpy.context.collection.objects.link(ob)
    return ob


def build_rig(r, mats):
    origin = bpy.data.objects.new('Hero', None); bpy.context.collection.objects.link(origin)
    origin.rotation_euler.x = pi / 2  # source Y up -> Blender Z up, source +Z (camera side) -> Blender -Y
    bones = {}; names = list(PAL)
    for name, (parent, offset) in r.bones.items():
        parts = [m for b, m in r.parts if b == name]
        if parts:
            part = merge(*parts)
            obj = mesh_object(name, part.V.tolist(), part.F.tolist())
            for col in names: obj.data.materials.append(mats[col])
            slots = np.argmin(np.sum((part.C[:, None, :] - np.asarray(list(PAL.values()))) ** 2, axis=2), axis=1)
            obj.data.polygons.foreach_set('material_index', slots.astype(np.int32))
            bm = bmesh.new(); bm.from_mesh(obj.data)
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(obj.data); bm.free()
            mod = obj.modifiers.new('Machined edges', 'BEVEL'); mod.width = .005; mod.segments = 2; mod.angle_limit = .5
        else:
            obj = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(obj)
        obj.parent = bones[parent] if parent else origin
        obj.rotation_mode = 'QUATERNION'
        bones[name] = obj
    return origin, bones


def key_poses(r, pose, bones, seq):
    """seq: list of (anim, i). Keys one pose every STEP frames, starting at frame 1."""
    for n, (anim, i) in enumerate(seq):
        frame = 1 + n * STEP
        data = pose(anim, i)
        for name, obj in bones.items():
            st = data.get(name, {})
            obj.location = r.bones[name][1] + np.array(st.get('t', (0, 0, 0)))
            obj.rotation_quaternion = Matrix(euler(*st.get('r', (0, 0, 0)))).to_quaternion()
            obj.scale = np.broadcast_to(st.get('s', 1.), (3,))
            g = 1.0 if st.get('glow') else 0.0
            obj.color = (g, g, g, 1)
            for attr in ('location', 'rotation_quaternion', 'scale', 'color'):
                obj.keyframe_insert(data_path=attr, frame=frame)
    return 1 + (len(seq) - 1) * STEP


# ------------------------------------------------------------------ effects (Blender world space)
def prim(kind, name, mat, loc, size):
    if kind == 'gear':
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=size, depth=size * 0.25, location=loc, rotation=(pi / 2, 0, 0))
        ob = bpy.context.object
        bm = bmesh.new(); bm.from_mesh(ob.data)
        side = [f for f in bm.faces if len(f.verts) == 4]
        bmesh.ops.inset_individual(bm, faces=side[::2], thickness=0.0, depth=size * 0.28)
        bm.to_mesh(ob.data); bm.free()
    elif kind == 'sphere':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=size, location=loc)
    elif kind == 'ring':
        bpy.ops.mesh.primitive_torus_add(major_radius=size, minor_radius=size * 0.07, location=loc, rotation=(pi / 2, 0, 0))
    elif kind == 'beam':
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=size, depth=1, location=loc, rotation=(0, pi / 2, 0))
    ob = bpy.context.object; ob.name = name
    ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


def beam_mesh(name, mat, a, b, r, seg=10):
    """A glowing tube from a to b, built directly in world space."""
    d = (b - a).normalized(); u = d.orthogonal().normalized(); v = d.cross(u)
    verts = []
    for p in (a, b):
        for k in range(seg):
            t = 2 * pi * k / seg
            verts.append(tuple(p + (u * cos(t) + v * sin(t)) * r))
    faces = [(k, (k + 1) % seg, seg + (k + 1) % seg, seg + k) for k in range(seg)]
    ob = mesh_object(name, verts, faces); ob.data.materials.append(mat)
    return ob


def keys(ob, path, pairs):
    for f, v in pairs:
        setattr(ob, path, v)
        ob.keyframe_insert(data_path=path, frame=f)


def show(ob, f0, f1):
    """Visible only between frames f0 and f1."""
    for f, hide in ((1, True), (f0, False), (f1, True)):
        ob.hide_render = hide; ob.keyframe_insert('hide_render', frame=f)  # booleans step, no easing


def spark(name, mat, loc, f0, size=.06):
    s = prim('sphere', name, mat, loc, size)
    keys(s, 'scale', [(f0, (.2, .2, .2)), (f0 + 3, (1.6, 1.6, 1.6)), (f0 + 8, (.1, .1, .1))])
    show(s, f0, f0 + 9)
    return s


def effects(hid, h, rel, mats):
    """h: hero height in metres; rel: first frame of the release (pose 4)."""
    amber = emissive('fx_amber', (1, .45, .06), 2.5)
    hot = emissive('fx_hot', (1, .72, .3), 2.2)
    steam = emissive('fx_steam', (.9, .9, .88), 1.5, alpha=.55)
    if hid == 0:  # cog shards burst from the bite point to 3 enemies
        hit = Vector((h * 0.95, 0, h * 0.45))
        spark('bite', hot, hit, rel + 2, .08)
        for n, d in enumerate([(1.0, .35), (.9, -.15), (.75, .7)]):
            g = prim('gear', f'shard{n}', mats['brass_hi'], hit, h * .09)
            end = hit + Vector((d[0] * h * .8, (n - 1) * .1, d[1] * h * .6))
            keys(g, 'location', [(rel + 3, tuple(hit)), (rel + 12, tuple(end))])
            keys(g, 'rotation_euler', [(rel + 3, (pi / 2, 0, 0)), (rel + 12, (pi / 2, 6 * pi, 0))])
            show(g, rel + 3, rel + 13)
            spark(f'shard_hit{n}', amber, end, rel + 12, .05)
    elif hid == 1:  # pressure shield on itself for 4 s, steam vents to the sides
        sh = prim('sphere', 'shield', emissive('fx_shield', (1, .5, .1), 1.2, alpha=.14), (0, 0, h * .5), h * .62)
        keys(sh, 'scale', [(rel, (.3, .3, .3)), (rel + 5, (1.08, 1.08, 1.08)), (rel + 9, (1, 1, 1)), (rel + 40, (1, 1, 1))])
        show(sh, rel, rel + 42)
        ring = prim('ring', 'shield_ring', amber, (0, 0, h * .5), h * .62)
        keys(ring, 'scale', [(rel, (.3, .3, .3)), (rel + 5, (1.1, 1.1, 1.1)), (rel + 12, (1.5, 1.5, 1.5))])
        show(ring, rel, rel + 12)
        for n, side in enumerate((-1, 1)):
            for k in range(3):
                p = prim('sphere', f'steam{n}{k}', steam, (side * h * .3, 0, h * .55), h * .08)
                keys(p, 'location', [(rel + k * 2, (side * h * .3, 0, h * .55)), (rel + 14 + k * 2, (side * h * 1.0, 0, h * (.75 + .1 * k)))])
                keys(p, 'scale', [(rel + k * 2, (.5, .5, .5)), (rel + 14 + k * 2, (2.2, 2.2, 2.2))])
                show(p, rel + k * 2, rel + 15 + k * 2)
    elif hid == 2:  # big gear flies down the lane through 3 targets, leaving amber sparks
        start = Vector((h * .5, 0, h * .62)); end = Vector((h * 3.2, 0, h * .55))
        g = prim('gear', 'cog_big', mats['brass_hi'], start, h * .16)
        keys(g, 'location', [(rel, tuple(start)), (rel + 14, tuple(end))])
        keys(g, 'rotation_euler', [(rel, (pi / 2, 0, 0)), (rel + 14, (pi / 2, -8 * pi, 0))])
        show(g, rel, rel + 15)
        spark('muzzle', hot, start, rel, .09)
        for k in range(5):
            t = (k + 1) / 6; p = start.lerp(end, t)
            spark(f'trail{k}', amber, p, rel + int(14 * t), .05)
    elif hid == 3:  # restoring beam to the most hurt ally behind, sparks on two allies
        src = Vector((h * .02, 0, h * .86))  # the lamp on its head
        for n, ally in enumerate([Vector((-h * 1.6, .05, h * .45)), Vector((-h * 1.1, -.1, h * .3))]):
            b = beam_mesh(f'beam{n}', hot if n == 0 else amber, src, ally, h * (.05 if n == 0 else .03))
            show(b, rel + n * 3, rel + 15 + n * 3)
            ring = prim('ring', f'heal{n}', amber, ally, h * .25)
            keys(ring, 'scale', [(rel + n * 3 + 2, (.4, .4, .4)), (rel + n * 3 + 14, (1.4, 1.4, 1.4))])
            show(ring, rel + n * 3 + 2, rel + n * 3 + 15)
            spark(f'ally{n}', amber, ally, rel + n * 3 + 2, .07)


def render(row, draft):
    hid, key, builder, _ = row
    print('Ultimate', hid, key, flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.eevee.taa_render_samples = 8 if draft else 32
    sc.render.resolution_x = 640; sc.render.resolution_y = 400
    sc.render.resolution_percentage = 50 if draft else 100
    sc.render.fps = 30
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'  # keeps the amber glow saturated
    sc.render.image_settings.file_format = 'PNG'
    world = bpy.data.worlds.new('Workshop'); sc.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.012, .011, .012, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1

    mats = {k: material(k, v) for k, v in PAL.items()}
    r, pose = builder()
    origin, bones = build_rig(r, mats)
    seq = [('idle', i % ANIMS['idle']) for i in range(LEAD)] + [('ultimate', i) for i in range(8)] + \
          [('idle', i % ANIMS['idle']) for i in range(TAIL)]
    last = key_poses(r, pose, bones, seq)
    rel = 1 + (LEAD + 4) * STEP
    extra = 40 if hid == 1 else 18
    sc.frame_start = 1; sc.frame_end = max(last, rel + extra)

    # hero size, from its first pose
    sc.frame_set(1); bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in bones.values() if o.type == 'MESH' for c in o.bound_box]
    h = max(p.z for p in pts) - min(p.z for p in pts)
    effects(hid, h, rel, mats)

    # floor: dark cast-iron plate with a soft reflection
    bpy.ops.mesh.primitive_plane_add(size=h * 14, location=(h * .6, h * 3, 0))
    floor = bpy.context.object
    fm = bpy.data.materials.new('floor'); fm.use_nodes = True
    fb = fm.node_tree.nodes['Principled BSDF']
    fb.inputs['Base Color'].default_value = (.06, .05, .045, 1); fb.inputs['Roughness'].default_value = .7
    fb.inputs['Metallic'].default_value = .2
    floor.data.materials.append(fm)

    # lights: warm key from upper left, cool rim from behind, amber fill from below the camera
    for name, kind, loc, power, col in (('key', 'AREA', (-h * 2, -h * 3, h * 4), 300 * h * h, (1, .88, .7)),
                                         ('rim', 'AREA', (h * 2, h * 3, h * 2.5), 90 * h * h, (.6, .75, 1)),
                                         ('fill', 'POINT', (h * .3, -h * 2, h * 1.2), 8 * h * h, (1, .55, .2))):
        ld = bpy.data.lights.new(name, kind); ld.energy = power; ld.color = col
        if kind == 'AREA': ld.size = h * 2
        lo = bpy.data.objects.new(name, ld); lo.location = loc
        lo.rotation_euler = (Vector((h * .6, 0, h * .4)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(lo)

    # camera: 3/4 side view like the atlas, hero facing right
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'
    cam.ortho_scale = h * (3.4 if hid == 2 else 3.6 if hid == 3 else 3.2)
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    look = Vector((h * (.9 if hid == 2 else -.2 if hid == 3 else .5), 0, h * .55))
    yaw, pitch = radians(-12), radians(16)
    d = Vector((sin(yaw) * cos(pitch), -cos(yaw) * cos(pitch), sin(pitch)))
    co.location = look + d * h * 10
    co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()

    out = OUT / f'hero_{hid}'; out.mkdir(parents=True, exist_ok=True)
    for f in out.glob('*.png'): f.unlink()
    sc.render.filepath = str(out) + '/'
    bpy.ops.render.render(animation=True)


args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ids = [int(s) for s in args if s.isdigit()] or [0, 1, 2, 3]
for hid in ids:
    render(HEROES[hid], '--draft' in args)
