"""Build indexed WebGL meshes from the same art as the Phaser fallback."""
from pathlib import Path
import sys
import random
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'heroes'))
from build_heroes import ROSTER, H, battle_rig
from hero_rig import euler, box, cyl, gear, merge, PAL, hexc

sys.path.insert(0, str(HERE))
from mesh_format import save


def hero(hid, fn):
    rig, pose = battle_rig(hid,fn)
    names = list(rig.bones)
    assert len(names) <= 24
    points, colors, bones = [], [], []
    for b,m in rig.parts:
        points.append(m.V[m.F.ravel()])
        colors.append(np.repeat(m.C,3,axis=0))
        bones.extend([names.index(b)] * m.F.size)
    clips = {}
    for anim in H.ANIMS:
        clips[anim] = []
        for i in range(H.ANIMS[anim]):
            p = pose(anim,i)
            matrices = {}
            for b in names:
                part = p.get(b,{})
                parent, offset = rig.bones[b]
                m = np.eye(4)
                m[:3,:3] = euler(*part.get('r',(0,0,0))) * np.asarray(part.get('s',1))
                m[:3,3] = offset + part.get('t',(0,0,0))
                matrices[b] = matrices[parent] @ m if parent else m
            clips[anim].append(np.array([m.T for m in matrices.values()]).round(5).ravel().tolist())
    save(f'hero_{hid}',np.vstack(points),np.vstack(colors),bones,8192,clips)


def floor():
    parts = []
    rng = random.Random(25)
    PAL.update({k:hexc('#'+v) for k,v in dict(tile='887264',tile2='796559',tile3='806d60',
        path='a58c70',edge='51443e',water='286977',deep='163945',shine='4ea1a1',
        blue='378b92',red='ad4939',copper='985035',timber='9f693d',coal='27232a').items()})
    def slab(x,z,w,d,y,h,c):
        parts.append(box(w,h,d,(x,y-h/2,z),c))
    def disc(x,z,r,h,y,c,n=16):
        parts.append(cyl(r,h,(x,y-h/2,z),'y',c,seg=n))
    slab(0,0,2600,2600,-60,25,'coal')
    slab(0,0,710,1550,-6,48,'edge')
    for sign,team in [(1,'blue'),(-1,'red')]:
        for col in range(-8,8):
            for row in range(16):
                x,z = (col+.5)*40, sign*(39+row*44+22)
                material = rng.choice(['tile','tile2','tile3','tile3'])
                if abs(abs(x)-160)<42 and row<9: material='path' if row%2 else 'oak'
                if row >= 9: material='edge'
                slab(x,z,39,43,0,8,material)
        for x in [-320,320]:
            side = np.sign(x)
            slab(x,sign*360,5,720,3,8,'brass')
            slab(x+side*20,sign*360,32,720,8,18,'iron_dk')
            for j in range(9):
                z = sign*(j*78+42)
                slab(x+side*21,z,30,73,12,6,'iron')
                slab(x+side*21,z,18,62,13,2,team if j%3==2 else 'iron_dk')
                for dz in [-28,28]: disc(x+side*21,z+dz,3,3,16,'brass_hi',8)
                if j%3==0:
                    px = x+side*19
                    disc(px,z,17,28,30,'iron_dk',8)
                    disc(px,z,14,5,33,'brass',8)
                    disc(px,z,9,13,46,'amber',8)
                    disc(px,z,12,6,51,'brass',8)
                parts.append(gear(41,9,14,(x+side*69,-14,z),'y','brass' if j%2 else 'iron'))
            for j in range(5):
                slab(side*(95+j*50),sign*479,47,52,4,13,'iron')
                slab(side*(95+j*50),sign*479,43,42,6,4,team)
        for z in [36,440,514,596]:
            slab(0,sign*z,640,6,2,12,'brass')
        # Clock plinth and inset faction ring
        for r,h,c in [(105,6,'iron_dk'),(100,9,'brass'),(95,10,team),(87,11,'coal')]:
            disc(0,sign*507,r,6,h,c,32)
        for j in range(12):
            a = j*np.pi/6
            disc(91*np.cos(a),sign*507+91*np.sin(a),3,3,13,'ivory',8)
        for x in (-235,235):
            parts.append(gear(62,7,16,(x,4,sign*573),'y','brass'))
            disc(x,sign*573,40,6,10,'iron_dk')
            disc(x,sign*573,23,7,16,team)
    # Cooling channel and two riveted crossing decks, flush with the walk surface.
    slab(0,0,640,68,-3,5,'water')
    for i in range(88):
        slab(rng.uniform(-310,310),rng.uniform(-30,30),rng.uniform(6,24),1.5,-2,1,rng.choice(['shine','deep']))
    for x in [-160,160]:
        slab(x,0,109,92,1,8,'coal')
        for j in range(-4,5):
            slab(x,j*10,98,9,4,5,'timber' if j%2 else 'oak')
        for k in [-1,1]:
            slab(x+k*50,0,9,98,8,12,'brass')
            for j in [-42,-21,0,21,42]:
                disc(x+k*50,j,3.5,2,10,'brass_hi',8)
            slab(x,44*k,100,5,6,5,'brass_hi')
    m = merge(*parts)
    save('board',m.V[m.F.ravel()],np.repeat(m.C,3,axis=0),np.zeros(m.F.size),16)


if __name__ == '__main__':
    floor()
    # IDs 0–3 are exported by Blender via hero-review/rig_battle.py.
    for hid,_,fn,_ in ROSTER[4:12]:
        hero(hid,fn)
    for name, data in zip(['intact','damaged','critical','ruin'], np.load(HERE/'tower_meshes.npz').values()):
        save(name,data[:,:3],data[:,3:],np.zeros(len(data)),4096)
