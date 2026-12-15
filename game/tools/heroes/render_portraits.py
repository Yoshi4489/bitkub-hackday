"""Render the selection portraits with Blender in background mode, using the sprite rigs."""
import sys
from pathlib import Path
from math import radians, pi, sin, cos
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Quaternion, Matrix

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
from heroes import HEROES, ANIMS, mix, P
from chest_heroes import CHEST
from hero_rig import PAL, box, ball, cyl, gear, merge, euler

OUT = HERE.parents[2] / 'public/assets/hero-anims/portraits'
MODEL = HERE / 'blender'
# Pose, azimuth from front, elevation, roll, portrait height, pivot offset from head (right/up).
SHOT = [
    ('attack', 1, 41, 14, -12, .63, -.008, -.039),
    ('attack', 0, 32, 12, 11, .79, -.025, -.125),
    ('attack', 1, 32, 11, -9, .56, -.02, -.018),
    ('ultimate', 2, 39, 10, 9, .68, 0, .081),
    ('attack', 3, 53, 20, -11, .89, -.085, .035),
    ('ultimate', 2, 35, 18, 9, .91, -.03, .044),
    ('idle', 1, 24, 7, -11, .88, .063, .028),
    ('idle', 1, 29, 10, -12, .86, -.085, -.052),
    ('attack', 1, 36, 12, 12, .96, -.063, -.147),
    ('move', 1, 32, 11, -8, .92, -.033, -.005),
    ('attack', 1, 33, 15, -12, 1.04, -.005, -.139),
    ('idle', 0, 42, 9, 10, .74, .018, -.003),
    ('attack', 1, 51, 19, 12, .82, .103, -.061),
    ('idle', 1, 35, 8, -9, .88, -.029, -.022),
    ('attack', 1, 36, 12, -9, 1.08, -.019, -.005),
    ('attack', 0, 30, 13, 11, .91, -.03, -.105),
]
# Ink, midtone and paper. Each silhouette sits against a different two-ink print.
INKS = [
    ('2c171f','b2472a','ffcd7c'),('10202b','26646d','c2e2bd'),
    ('321f22','ad622d','ffe3a1'),('1a2730','549883','e8edb7'),
    ('16222b','38716d','bcd79a'),('341828','bd4226','ffab5a'),
    ('23243a','606497','d9d8bc'),('321929','874551','ffcd90'),
    ('1b202b','4c6775','c7d6b6'),('281921','942d21','ffbd69'),
    ('17202b','237073','c7e0bd'),('221833','715379','fac6a2'),
    ('0d2030','236a78','92d8cb'),('331925','9d3731','ffd484'),
    ('1a1c33','4b5f8a','b6e1d8'),('28171e','a44326','ffcf62'),
]

def rgb(s):
    return np.array([int(s[i:i+2],16)/255 for i in (0,2,4)])


def print_texture(hid, width=640, height=800):
    """Camera-space screen print. Return packed pigment and grain textures for the shaders."""
    rng = np.random.default_rng(700+hid)
    y,x = np.mgrid[0:height,0:width] / height
    u=x-.4+.06*cos(hid)
    v=y-.595
    a=np.arctan2(v,u)
    d=np.hypot(u,v)
    grain=rng.normal(0,.04,x.shape)
    for j in range(120):
        # short dry-brush marks on the plate
        angle=rng.normal(.48,.05)
        t=x-rng.uniform(0,.8); z=y-rng.random()
        grain += (np.abs(t-angle*z)<rng.uniform(.0004,.002))*(np.abs(z)<rng.random()*.19)*rng.uniform(-.21,.23)
    ink,mid,light=map(rgb,INKS[hid])
    mask=.96-1.03*d+.09*v+.155*(np.cos(a*(13+hid%5)+hid)>.05)
    mask-=.18*((np.sin((x-.42*y)*36+hid)>0)&(d>.41))
    mask+=.07*((np.sin((x-y*.37)*280)>.38)&(d>.38))
    mask+=.29*((d<.33)&(d>.319))
    mask+=.18*((d<.358)&(d>.35))
    mask+=.25*((d<.387)&(d>.363)&(np.cos(60*a)>.56))
    mask-=np.clip(.9-2*y-.44*x,0,.57)
    mask+=grain*.38
    t=mask[...,None]
    paper=ink+(mid-ink)*np.clip(2*t,0,1)+(light-mid)*np.clip(2*t-1,0,1)
    def texture(name, col):
        img=bpy.data.images.new(name,width,height,alpha=False)
        img.colorspace_settings.name='Non-Color'
        buf=np.ones((height,width,4),np.float32)
        buf[:,:,:3]=np.clip(col,0,1)
        img.pixels.foreach_set(buf.ravel()); img.update(); img.pack()
        return img
    return (texture('Dial • paper',np.clip(paper+grain[...,None],0,1)**2.2),
            texture('Etching',(.5+grain*2+np.sin(482*x-197*y)*.041)[...,None]))


def shader(name, base, textures, hid):
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*base,1)
    mat.use_nodes=True
    tree=mat.node_tree
    tree.nodes.clear()
    def node(kind,x,y):
        n=tree.nodes.new('ShaderNode'+kind);n.location=(x,y)
        return n
    def link(val,inp):
        if hasattr(val,'node'):tree.links.new(val,inp)
        else:inp.default_value=val
    def calc(op,a,b,x,y):
        n=node('Math',x,y);n.operation=op
        link(a,n.inputs[0]);link(b,n.inputs[1]);return n.outputs[0]
    tc=node('TexCoord',-1280,-420)
    tex=node('TexImage',-1030,-450)
    tex.image=textures[0 if name=='Paper' else 1]
    link(tc.outputs['Window'],tex.inputs[0])
    color=tex.outputs[0]
    if name!='Paper':
        normal=node('NewGeometry',-1450,270).outputs['Normal']
        dot=node('VectorMath',-1160,280);dot.operation='DOT_PRODUCT'
        link(normal,dot.inputs[0]);link((-.26,-.63,.73),dot.inputs[1])
        # Copper key light and a cold, inked shadow with dry brush variation.
        ao=node('AmbientOcclusion',-1070,10)
        ao.inputs['Distance'].default_value=.105
        ao.samples=3
        shade=calc('MULTIPLY_ADD',dot.outputs['Value'],.46,-831,260)
        shade.node.inputs[2].default_value=.23
        shade=calc('ADD',shade,calc('MULTIPLY',ao.outputs['AO'],.22,-780,25),-573,210)
        grain=calc('SUBTRACT',color,.5,-690,-320)
        shade=calc('ADD',shade,calc('MULTIPLY',grain,.34,-460,-175),-287,200)
        ramp=node('ValToRGB',-78,220)
        link(shade,ramp.inputs[0])
        stops=ramp.color_ramp.elements
        stops.remove(stops[1])
        dark=rgb('100f1a')
        accent=rgb(INKS[hid][1])
        light=rgb(INKS[hid][2])
        tone=np.array(base)
        if name=='amber':
            bands=[(0,'ff6413'),(.46,'ffb52a'),(.8,'fff7bb')]
            colors=[(t,rgb(c)) for t,c in bands]
        else:
            colors=[(0,dark),(.19,dark+.10*accent),(.28,tone*.38+accent*.07),
                    (.5,tone*.79+accent*.11),(.685,tone*1.08+light*.1),(.85,tone*1.21+light*.20),
                    (.943,light*.68+tone*.62)]
        for j,(t,c) in enumerate(colors):
            stop=stops.new(t) if j else stops[0]
            stop.color=(*np.clip(c,0,1)**2.2,1)
        ramp.color_ramp.interpolation='CONSTANT'
        edge=node('LayerWeight',-260,-405)
        edge.inputs[0].default_value=.5
        rim=node('ValToRGB',24,-220)
        link(edge.outputs['Facing'],rim.inputs[0])
        rim.color_ramp.elements[0].position=.48
        rim.color_ramp.elements[1].position=.83
        mixnode=node('MixRGB',302,210)
        link(rim.outputs[0],mixnode.inputs[0]);link(ramp.outputs[0],mixnode.inputs[1])
        mixnode.inputs[2].default_value=(*light**2.2,1)
        noisy=node('MixRGB',519,210);noisy.blend_type='OVERLAY'
        noisy.inputs[0].default_value=.36
        link(mixnode.outputs[0],noisy.inputs[1]);link(color,noisy.inputs[2])
        color=noisy.outputs[0]
    emit=node('Emission',771,200);link(color,emit.inputs[0])
    link(emit.outputs[0],node('OutputMaterial',1000,200).inputs[0])
    return mat

def mesh_object(name, vertices, faces):
    data=bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    ob=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(ob)
    return ob


def make_rig(r, pose, mats, scene):
    # Rigid joints keep the sprite hierarchy. Y up in source space becomes Z up in Blender.
    origin=bpy.data.objects.new('Brass Hours',None)
    bpy.context.collection.objects.link(origin)
    origin.rotation_euler.x=pi/2
    origin.empty_display_size=.03
    bones={}
    names=list(PAL)
    for name,(parent,offset) in r.bones.items():
        parts=[m for b,m in r.parts if b==name]
        if parts:
            part=merge(*parts)
            obj=mesh_object(name,part.V.tolist(),part.F.tolist())
            for col in names:
                obj.data.materials.append(mats[col])
            slots=np.argmin(np.sum((part.C[:,None,:]-np.asarray(list(PAL.values())))**2,axis=2),axis=1)
            obj.data.polygons.foreach_set('material_index',slots.astype(np.int32))
            bm=bmesh.new();bm.from_mesh(obj.data)
            bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
            bm.to_mesh(obj.data);bm.free()
            mod=obj.modifiers.new('Machined edges','BEVEL')
            mod.width=.005;mod.segments=2;mod.angle_limit=.5
            mod.use_clamp_overlap=False
        else:
            obj=bpy.data.objects.new(name,None);obj.empty_display_size=.03
            bpy.context.collection.objects.link(obj)
        obj.parent=bones[parent] if parent else origin
        obj.rotation_mode='QUATERNION'
        bones[name]=obj
    starts={}
    frame=1
    for anim,n in ANIMS.items():
        starts[anim]=frame
        scene.timeline_markers.new(anim,frame=frame)
        for i in range(n):
            data=pose(anim,i)
            for name,obj in bones.items():
                state=data.get(name,{})
                obj.location=r.bones[name][1]+np.array(state.get('t',(0,0,0)))
                obj.rotation_quaternion=Matrix(euler(*state.get('r',(0,0,0)))).to_quaternion()
                obj.scale=np.broadcast_to(state.get('s',1.),(3,))
                for attr in ('location','rotation_quaternion','scale'):
                    obj.keyframe_insert(data_path=attr,frame=frame)
            frame+=1
    scene.frame_end=frame-1
    return bones,starts


def maquette(hid, textures):
    key, center, yaw, scale = [
        ('hound',(0,-1.16,1.93),57,2.58),
        ('guard',(0,-.18,2.55),66,2.62),
        ('gunner',(.06,-.1,2.41),60,2.46),
        ('amber',(.16,-.12,2.24),66,2.43),
    ][hid]
    with bpy.data.libraries.load(str(HERE.parent/'hero-review'/(key+'.blend'))) as (src,dst):
        dst.objects=src.objects
    mats={}
    for ob in dst.objects:
        bpy.context.collection.objects.link(ob)
        mat=ob.active_material
        name=mat.name.split('.')[0]
        if name not in mats:
            col=np.array(mat.diffuse_color[:3])**(1/2.2)
            mats[name]=shader('amber' if name=='sun' else name,col,textures,hid)
        ob.active_material=mats[name]
    return Vector(center),yaw,scale


def render(row, draft):
    hid,key,builder,ref=row
    print('Portrait',hid,key,flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine='CYCLES'
    sc.cycles.device='CPU'
    sc.cycles.samples=2 if draft else 7
    sc.cycles.use_denoising=False
    sc.cycles.max_bounces=0
    sc.render.resolution_x=480
    sc.render.resolution_y=600
    sc.render.resolution_percentage=50 if draft else 100
    sc.render.image_settings.file_format='PNG'
    sc.render.image_settings.color_mode='RGB'
    sc.render.fps=10
    sc.view_settings.view_transform='Standard'
    dest=OUT if not draft else MODEL/'draft'
    dest.mkdir(parents=True,exist_ok=True)
    sc.render.filepath=str(dest/f'hero_{hid}.png')
    textures=print_texture(hid)
    anim,frame,yaw,pitch,roll,scale,dx,dy=SHOT[hid]
    if hid<4:
        focus,yaw,scale=maquette(hid,textures)
        dx=dy=0
    else:
        mats={k:shader(k,v,textures,hid) for k,v in PAL.items()}
        r,pose=builder()
        from portrait_trim import engrave
        engrave(hid,r)
        bones,starts=make_rig(r,pose,mats,sc)
        sc.frame_set(starts[anim]+frame)
        focus=bones['head'].matrix_world.translation.copy()
    yaw,pitch,roll=map(radians,(yaw,pitch,roll))
    axis=Vector((cos(yaw)*cos(pitch),-sin(yaw)*cos(pitch),sin(pitch)))
    rotation=axis.to_track_quat('Z','Y') @ Quaternion((0,0,1),roll)
    camera=bpy.data.cameras.new('Portrait')
    camera.type='ORTHO';camera.ortho_scale=scale
    sc.camera=bpy.data.objects.new('Portrait',camera)
    bpy.context.collection.objects.link(sc.camera)
    sc.camera.location=focus+rotation@Vector((dx,dy,4))
    sc.camera.rotation_euler=rotation.to_euler()
    paper=mesh_object('Letterpress',[(-2,-2,0),(2,-2,0),(2,2,0),(-2,2,0)],[(0,1,2,3)])
    paper.parent=sc.camera;paper.location=(0,0,-7)
    paper.data.materials.append(shader('Paper',np.ones(3),textures,hid))
    if not draft and hid>=4:
        for area in bpy.context.screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_perspective='CAMERA'
                area.spaces.active.overlay.show_overlays=False
                area.spaces.active.shading.color_type='MATERIAL'
        prefs=bpy.context.preferences.filepaths
        prefs.save_version=0
        prefs.file_preview_type='NONE'
        sc.render.filepath='//../../../../public/assets/hero-anims/portraits/hero_'+str(hid)+'.png'
        bpy.ops.wm.save_as_mainfile(filepath=str(MODEL/f'hero_{hid}.blend'),compress=True)
        sc.render.filepath=str(dest/f'hero_{hid}.png')
    bpy.ops.render.render(write_still=draft or hid>=4)
    if not draft:
        sc.render.image_settings.file_format='WEBP'
        sc.render.image_settings.quality=87
        bpy.data.images['Render Result'].save_render(str(OUT/f'hero_{hid}.webp'),scene=sc)


args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
ids=[int(s) for s in args if s.isdigit()] or list(range(16))
OUT.mkdir(exist_ok=True,parents=True)
MODEL.mkdir(exist_ok=True,parents=True)
for hid in ids:
    render((HEROES+CHEST)[hid], '--draft' in args)
