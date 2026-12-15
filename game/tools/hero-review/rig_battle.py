"""blender -b --factory-startup -P game/tools/hero-review/rig_battle.py"""
from math import pi, sin, cos
from pathlib import Path
import sys
import bpy
import numpy as np
from mathutils import Matrix, Euler, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'arena'))
from mesh_format import save


def bind(section, centre):
    x,y,z = centre
    side = 1 if x > 0 else 0
    if section == 'Stride':
        return 2 + side
    if section == 'Spring carriage' and abs(x) > .24 and z < 1.5:
        return 2 + side + (2 if y > 0 else 0)
    if section == 'Racing pennant' and y > .6:
        return 6
    if section in ('Vigil','Furnace knight','The watchman','Halo'):
        return 1
    if (section in ('Bulwark','Daybreak lens')
        or (section == 'Midnight coat' and abs(x) > .5 and z > 1.65)
        or (section == 'Escapement' and y < .15)
        or (section == 'Enamel mantle' and z > 1.18 and
            (abs(x) > .42 or (x < -.25 and y < -.4)))):
        return 4 + side
    return 0


def pivot(x,y,z, pitch=0, roll=0, yaw=0):
    p = Vector((x,y,z))
    return Matrix.Translation(p) @ Euler((pitch,roll,yaw)).to_matrix().to_4x4() @ Matrix.Translation(-p)


def pose(i,clip,t):
    wave = sin(2*pi*t)
    stride = wave if clip == 'move' else 0
    breathe = .035*wave if clip == 'idle' else 0
    hit = sin(pi*t)**2 if clip == 'attack' else 0
    wind = sin(pi*min(t*1.85,1)) if clip == 'ultimate' else 0
    burst = sin(pi*max(0,(t-.4)/.6)) if clip == 'ultimate' else 0
    fall = t*t if clip == 'down' else 0
    lift = .08*abs(stride) + breathe + [.36,.03,.11,.42][i]*burst
    body = Matrix.Translation((0,(.17 if i==2 else -.26)*hit,lift)) @ pivot(
        0,0,.18, -.17*hit + .12*wind - .16*burst + 1.47*fall, .04*stride, .26*wind-.19*burst)
    head = pivot(0, -1.04 if i==0 else 0, [1.65,2.57,2.18,2][i],
                 .32*hit if not i else -.09*hit, 0, breathe*2-.26*wind)
    bones = [body,body @ head]
    for f in ([-1,1] if not i else [0]):
        for s in [-1,1]:
            swing = stride*s*(f or 1)
            leg = pivot(0,f*.67,1.28,.52*swing + f*.38*burst)
            # Diagonal paw pairs lift together on the recovery stroke.
            recovery = max(0, -s*(f or 1)*cos(2*pi*t)) if clip=='move' else 0
            bones.append(body @ Matrix.Translation((0,0,.16*recovery-.065*abs(stride))) @ leg)
    if not i:
        bones.append(body @ pivot(0,.68,1.4,.23*wave,0,.23*stride))
    else:
        for s in [-1,1]:
            shoulder = [0,.86,.54,.43][i]
            punch = [-1.3*hit*(s==1), .28*hit, -.31*hit][i-1]
            raise_arm = [-1.18*wind-.65*burst, -.33*burst+.64*wind, -.52*burst][i-1]
            if i==2 and s<0:
                raise_arm,punch = -.65*wind,0
            bones.append(body @ pivot(s*shoulder,0,[0,2.34,2.,1.88][i],
                                      -.24*s*stride+punch+raise_arm, -s*burst*(.18 if i==2 else .53)))
    return bones


def export(i,name):
    with bpy.data.libraries.load(str(HERE/(name+'.blend'))) as (source, dest):
        dest.objects = source.objects
    points,colors,bones = [],[],[]
    for ob in dest.objects:
        if ob.type != 'MESH': continue
        mesh = ob.data
        mesh.calc_loop_triangles()
        xyz = np.empty(3*len(mesh.vertices),'f')
        mesh.vertices.foreach_get('co', xyz)
        xyz = xyz.reshape(-1,3)
        joint = bind(ob.name.split(' • ')[0],(xyz.min(0)+xyz.max(0))/2)
        idx = np.empty(3*len(mesh.loop_triangles),'i')
        mesh.loop_triangles.foreach_get('vertices',idx)
        points.append(xyz[idx])
        rgb = np.array(ob.active_material.diffuse_color[:3])**(1/2.2)
        colors.append(np.tile(rgb,(len(idx),1)))
        bones.extend([joint]*len(idx))
    xyz = np.vstack(points)
    # Blender -Y forward, Z up to arena +X forward, Y up.
    change = Matrix(((0,-1,0,0),(0,0,1,-float(xyz[:,2].min())),(-1,0,0,0),(0,0,0,1)))
    change = Matrix.Scale([.336,.356,.335,.34][i],4) @ change
    xyz = xyz @ np.array(change)[:3,:3].T + np.array(change)[:3,3]
    clips = {}
    for clip,n in [('idle',8),('move',6),('attack',5),('down',5),('ultimate',10)]:
        frames = []
        for frame in range(n):
            t = frame/(n if clip in ('idle','move') else n-1)
            mats = [np.array(change @ m @ change.inverted()).T for m in pose(i,clip,t)]
            frames.append(np.array(mats).round(5).ravel().tolist())
        clips[clip] = frames
    save(f'hero_{i}',xyz,np.vstack(colors),bones,8192,clips)
    print(name,len(xyz)//3,'triangles',np.bincount(bones))


for i,name in enumerate(['hound','guard','gunner','amber']):
    export(i,name)
