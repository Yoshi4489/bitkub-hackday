"""Preview-only Brass Hours maquettes. Run in Blender 5 background mode."""
from pathlib import Path
from math import sin,cos,pi,radians
import bpy
from mathutils import Vector, Euler
import bmesh

OUT=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
scene=bpy.context.scene
M={}
for name,rgb,metal,rough in [
 ('carbon','191a24',.55,.45), ('slate','384056',.55,.34),('steel','6a7485',.65,.34),
 ('gold','db9341',.68,.3),('edge','ffd382',.62,.3),('bronze','925233',.6,.32),
 ('teal','146b72',.32,.31),('jade','52b6a1',.33,.34),('bone','f3deba',.25,.37),
 ('ox','7a2033',.26,.49),('red','d33939',.18,.5),('blue','384586',.18,.46),
 ('sun','ff8919',.22,.26),('light','ffe579',.12,.26),('aqua','66ffed',.14,.24)]:
    m=M[name]=bpy.data.materials.new(name)
    rgb=tuple((int(rgb[i:i+2],16)/255)**2.2 for i in (0,2,4))
    m.diffuse_color=(*rgb,1); m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    for key,v in [('Base Color',(*rgb,1)),('Metallic',metal),('Roughness',rough)]:
        bs.inputs[key].default_value=v
    if name in ('sun','light','aqua'):
        bs.inputs['Emission Color'].default_value=(*rgb,1)
        bs.inputs['Emission Strength'].default_value=1.55

def mesh(verts,faces,color,bev=.01,rot=(0,0,0),p=(0,0,0)):
    me=bpy.data.meshes.new(color)
    me.from_pydata(verts,[],faces)
    bm=bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    if bev:
        bmesh.ops.bevel(bm,geom=list(bm.verts)+list(bm.edges),offset=bev,segments=2,affect='EDGES',clamp_overlap=True)
    bm.to_mesh(me); bm.free()
    me.transform(Euler(tuple(map(radians,rot))).to_matrix().to_4x4())
    for v in me.vertices: v.co+=Vector(p)
    me.materials.append(M[color])
    ob=bpy.data.objects.new(section+' • '+color,me)
    group.objects.link(ob)
    return ob

def loft(rows,color,n=8,bev=.015,rot=(0,0,0),p=(0,0,0)):
    v=[]; faces=[]
    for x,y,z,rx,ry in rows:
        for i in range(n):
            a=(i+.5)*2*pi/n
            v.append((x+rx*cos(a),y+ry*sin(a),z))
    for i in range(len(rows)-1):
        for j in range(n):
            k=i*n+j; l=i*n+(j+1)%n
            faces.append((k,l,l+n,k+n))
    faces+=[list(range(n)), list(range(len(v)-n,len(v)))]
    return mesh(v,faces,color,bev,rot,p)

def block(p,d,c,b=.025,rot=(0,0,0)):
    x,y,z=[a/2 for a in d]
    return mesh([(i*x,j*y,k*z) for i in (-1,1) for j in (-1,1) for k in (-1,1)],
        [(0,1,3,2),(4,5,7,6),(0,1,5,4),(2,3,7,6),(0,2,6,4),(1,3,7,5)],c,b,rot,p)

def disk(p,r,h,c,axis='z',n=24,r2=None,b=.009):
    a=r if r2 is None else r2
    return loft([(0,0,-h/2,r,r),(0,0,h/2,a,a)],c,n,b,{'x':(0,90,0),'y':(90,0,0),'z':(0,0,0)}[axis],p)

def beam(a,b,r,c,r2=None,n=10):
    v=Vector(b)-Vector(a)
    ob=disk((0,0,0),r,v.length,c,n=n,r2=r2)
    mat=v.to_track_quat('Z','Y').to_matrix().to_4x4()
    mat.translation=(Vector(a)+Vector(b))/2
    ob.data.transform(mat)

def fin(points,y,d,c,b=.009,angle=0):
    n=len(points)
    v=[(x,y+k*d/2+angle*x,z) for k in (-1,1) for x,z in points]
    faces=[list(range(n)),list(range(n,2*n))]
    for i in range(n):
        j=(i+1)%n
        faces.append((i,j,j+n,i+n))
    mesh(v,faces,c,b)

def torus(p,r,w,c,rot=(90,0,0),n=36):
    v=[]; f=[]
    for i in range(n):
        a=2*pi*i/n
        for j in range(8):
            t=2*pi*j/8; rr=r+w*cos(t)
            v.append((rr*cos(a),rr*sin(a),w*sin(t)))
            k=i*8+j; h=i*8+(j+1)%8
            f.append((k,h,(h+8)%(n*8),(k+8)%(n*8)))
    mesh(v,f,c,0,rot,p)

def cog(x,y,z,r,c='gold',n=12):
    torus((x,y,z),r*.81,r*.105,c,n=n*3)
    for i in range(n):
        a=i*2*pi/n
        block((x+sin(a)*r*.925,y,z+cos(a)*r*.925),(r*.185,r*.155,r*.235),c,.009,(0,a*180/pi,0))

def dial(x,y,z,r,glow='sun',clock=False):
    for d,s,c in [(0,1,'carbon'),(.13,.91,'gold'),(.24,.77,'carbon'),(.31,.63,'bone' if clock else glow)]:
        disk((x,y-d*r,z),r*s,r*.16,c,'y',32,b=.005)
    torus((x,y-.27*r,z),r*.8,r*.045,'edge')
    if clock:
        for i in range(12):
            a=i*pi/6
            block((x+r*.51*sin(a),y-.41*r,z+r*.51*cos(a)),(.032*r,.036*r,.133*r),'bronze',.001,(0,i*30,0))
        for a in (-.97,.55):
            beam((x,y-.44*r,z),(x+r*.44*sin(a),y-.44*r,z+r*.44*cos(a)),.043*r,'carbon',n=6)
        disk((x,y-.46*r,z),.1*r,.038,'red','y',12)
    else:
        disk((x,y-.4*r,z),.34*r,.018,'light' if glow=='sun' else 'bone','y',24)

def hub(x,y,z,r,sign):
    for offset,f,c in [(0,1,'carbon'),(.12,.88,'gold'),(.24,.67,'slate'),(.32,.4,'edge'),(.42,.23,'carbon')]:
        disk((x+sign*offset*r,y,z),r*f,.17*r,c,'x',12,b=.005)

def boots(width,size,mat):
    global section
    for s in (-1,1):
        section='Stride'
        x=s*width; y=s*.13
        beam((x,y,.28),(x*.89,0,1.4),.13*size,'carbon',.155*size)
        for h,r,c in [(.12,.22,'carbon'),(.24,.212,mat),(.365,.195,'gold')]:
            block((x,y-.078,h),(2*r*size,.65*size,.17 if h<.3 else .063),c,.052 if h<.3 else .015)
        loft([(x,y,.3,.155*size,.17*size),(x,y,.69,.21*size,.215*size),(x,y+.02,.8,.185*size,.183*size)],mat)
        disk((x,y,.685),.211*size,.05,'gold',n=12)
        block((x,y-.19*size,.778),(.249*size,.15,.24),mat,.045,(0,45,0))
        block((x,y-.279*size,.778),(.092,.036,.092),'edge',.008,(0,45,0))
        hub(x+.148*s*size,y,.804,.109*size,s)
        disk((x*.92,y/2,1.084),.176*size,.26,'slate',n=10)
        disk((x*.92,y/2,1.03),.185*size,.059,'bronze',n=12)

def eyes(y,z,w,glow='light',tilt=13):
    for s in (-1,1):
        block((s*w*.49,y,z),(w*.79,.044,w*.235),glow,.017,(0,-s*tilt,0))
        block((s*w*.55,y+.006,z+.067),(w*1.06,.075,w*.136),'gold',.011,(0,-s*tilt,0))

def paw(x,y,z,r):
    block((x,y,z),(.4*r,.53*r,.28*r),'carbon',.067*r)
    for i in (-1,0,1):
        block((x+.129*r*i,y-.23*r,z-.035*r),(.114*r,.215*r,.18*r),'gold',.031*r,(14,0,0))

def blade(x,y,z,s,scale,c):
    pts=[(0,0),(.23,.1),(.54,.78),(.13,.52),(-.04,.25)]
    fin([(x+s*u*scale,z+v*scale) for u,v in pts],y,.103*scale,c,.019)
    fin([(x+s*u*scale,z+v*scale) for u,v in [(.075,.112),(.188,.18),(.452,.664),(.172,.44)]],y-.06*scale,.019,'edge',.004)
def hound():
    global section
    section='Spring carriage'
    loft([(0,0,.95,.29,.82),(0,0,1.27,.43,1.02),(0,-.07,1.56,.45,.94),(0,-.16,1.7,.29,.74)],'slate',10,.035)
    for j in range(4):
        y=.56-.32*j
        block((0,y,1.61+.055*j),(.75,.36,.155),'teal' if j%2 else 'carbon',.04,(14,0,0))
        block((0,y+.114,1.69+.055*j),(.73,.038,.042),'gold',.009,(14,0,0))
    for s in [-1,1]:
        for j in range(3): beam((s*.355,.34-j*.22,1.43),(s*.39,.66-j*.22,1.89),.085,'gold',.024)
        for f in [-1,1]:
            x=.415*s; y=f*.668+s*.125
            hub(x*1.22,y,1.285,.353,s)
            beam((x,y,1.31),(x,y+f*.34,.68),.207,'teal',.133)
            hub(x*1.18,y+f*.34,.68,.158,s)
            beam((x,y+f*.34,.69),(x,y+f*.135,.195),.129,'carbon',.096)
            for h in [.27,.36]: disk((x,y+f*.18,h),.143,.064,'gold',n=10)
            paw(x,y+f*.14-.081,.176,1.12)
    section='Racing pennant'
    for a,b,r,r2,c in [((0,.68,1.41),(0,1.33,1.62),.155,.1,'carbon'),((0,1.25,1.61),(0,1.87,2.12),.208,.08,'teal'),((0,1.8,2.07),(.016,1.91,2.21),.111,.012,'edge')]: beam(a,b,r,c,r2)
    beam((0,-.49,1.24),(0,-1.09,1.91),.337,'carbon',.315)
    disk((0,-.958,1.625),.498,.213,'red',n=12)
    disk((0,-.938,1.548),.462,.103,'ox')
    for s in (-1,1):
        beam((s*.41,-.85,1.62),(s*.752,.017,1.747),.117,'red',.063,6)
        beam((s*.752,.017,1.747),(s*.91,.397,1.586),.083,'ox',.009,6)
    section='Vigil'
    loft([(0,-1.15,1.62,.28,.23),(0,-1.24,1.81,.465,.39),(0,-1.242,2.17,.481,.397),(0,-1.19,2.359,.31,.268)],'teal',10,.028)
    for s in (-1,1):
        blade(s*.218,-1.138,2.12,s,.914,'carbon')
        hub(s*.457,-1.149,1.996,.203,s)
        for i in range(2):
            blade(s*.31,-1.395+i*.158,1.68+i*.11,s,.57,'gold' if i else 'teal')
    block((0,-1.56,2.008),(.775,.235,.317),'carbon',.09)
    eyes(-1.68,2.046,.34,'sun',19)
    fin([(-.153,2.33),(.153,2.33),(0,2.047)],-1.607,.161,'gold')
    block((0,-1.696,1.838),(.51,.48,.203),'bone',.062)
    block((0,-1.949,1.869),(.314,.142,.166),'carbon',.057)
    block((0,-1.701,1.654),(.46,.418,.095),'gold',.026)
    for s in [-1,1]:
        disk((s*.19,-1.834,1.711),.008,.135,'edge',n=7,r2=.049)
    dial(0,-1.217,1.325,.193)

def guard():
    global section
    boots(.445,1.63,'slate')
    section='Pressure hull'
    loft([(0,0,1.1,.465,.37),(0,0,1.37,.599,.424),(0,0,1.52,.66,.47),
          (0,0,2.22,.886,.569),(0,0,2.56,.684,.482)],'ox',12,.04)
    for z,r,h,c in [(1.24,.55,.167,'carbon'),(1.335,.581,.072,'gold'),(2.49,.565,.16,'gold')]:
        ob=disk((0,0,z),r,h,c,n=14)
        for v in ob.data.vertices: v.co.y*=.827
    for s in (-1,1):
        for j in range(3):
            block((s*(.386+j*.079),-.376,1.53+j*.212),(.412,.141,.168),'slate',.038,(0,-s*19,0))
        x=s*.4
        disk((x,.305,2.55),.149,.99,'carbon',n=12)
        for z in (2.75,2.97,3.079): disk((x,.305,z),.181,.073,'gold' if z!=2.97 else 'bronze',n=12)
        disk((x,.305,3.121),.105,.022,'sun')
    cog(0,-.528,1.956,.539,'bronze',16)
    dial(0,-.583,1.956,.441,clock=True)
    dial(0,-.529,1.291,.146)
    section='Bulwark'
    for s in [-1,1]:
        x=s*.986; y=s*.094
        beam((s*.57,0,2.323),(x,y,2.313),.257,'carbon')
        beam((x,y,2.37),(x,y-.122,1.632),.226,'carbon')
        loft([(x,y,2.123,.42,.412),(x,y,2.273,.458,.453),(x,y,2.55,.411,.409),(x,y,2.678,.248,.254)],'slate',10,.025)
        for z,r in [(2.154,.436),(2.248,.46),(2.593,.368)]: disk((x,y,z),r,.052,'gold',n=10)
        hub(x+s*.376,y,2.4,.202,s)
        for i in [-1,0,1]: disk((x+i*.168,y-.408+abs(i)*.05,2.406),.039,.07,'edge','y',8)
        x*=1.081
        hub(x+s*.197,y-.05,1.842,.206,s)
        y-=.193
        disk((x,y,1.443),.356,.68,'ox',n=12,r2=.321)
        for z,r,h,c in [(1.176,.4,.118,'gold'),(1.296,.395,.092,'carbon'),(1.681,.357,.084,'gold')]:
            disk((x,y,z),r,h,c,n=12)
        for i in (-1,0,1):
            block((x+i*.166,y-.334+abs(i)*.044,1.491),(.084,.06,.227),'sun',.023)
        block((x,y-.072,.982),(.658,.664,.418),'carbon',.082)
        for i in range(4):
            block((x+(i-1.5)*.154,y-.388,1.01),(.14,.204,.271),'bronze',.035)
            block((x+(i-1.5)*.154,y-.49,1.058),(.078,.049,.108),'gold',.011)
        block((x-s*.333,y-.21,1.053),(.202,.274,.294),'slate',.046)
    section='Furnace knight'
    disk((0,-.092,2.602),.422,.112,'carbon',n=14)
    loft([(0,-.18,2.572,.293,.251),(0,-.19,2.861,.363,.329),(0,-.14,3.09,.271,.26),(0,-.1,3.165,.116,.119)],'slate',12)
    block((0,-.457,2.811),(.616,.221,.231),'carbon',.062)
    eyes(-.581,2.835,.27,'sun',11)
    for i in range(-2,3): block((i*.071,-.51+.012*abs(i),2.646),(.043,.083,.166),'gold',.011)
    for s in [-1,1]: blade(s*.235,-.135,2.779,s,.789,'gold')
    fin([(-.077,3.093),(0,3.482),(.077,3.093),(0,2.931)],-.284,.17,'red')
    for s in [-1,1]:
        block((s*.234,-.452,2.97),(.35,.142,.085),'gold',.019,(0,-s*16,0))
    dial(0,-.491,3.02,.093)
def gunner():
    global section
    boots(.282,1.05,'slate')
    section='Midnight coat'
    loft([(0,.023,1.178,.398,.282),(0,0,1.43,.292,.22),(0,0,2.084,.481,.296),
          (0,0,2.207,.395,.251)],'blue',10,.021)
    for s in [-1,1]:
        fin([(s*.067,1.606),(s*.391,1.547),(s*.745,.679),(s*.449,.292),(s*.157,.745)],.287,.127,'blue',.016,s*.338)
        fin([(s*.391,1.49),(s*.724,.679),(s*.597,.543)],.233,.04,'gold',.007,s*.338)
        fin([(s*.04,1.568),(s*.418,2.092),(s*.272,2.282)],-.247,.129,'slate')
        beam((s*.056,-.327,1.65),(s*.381,-.29,2.116),.021,'edge')
        disk((s*.548,0,1.994),.18,.293,'slate',n=10)
        disk((s*.548,0,2.078),.199,.076,'gold',n=10)
        hub(s*.664,0,2,.121,s)
    disk((0,0,1.34),.365,.15,'carbon',n=10)
    dial(0,-.348,1.342,.128,clock=True)
    for i in [-1,1]: block((i*.218,-.275,1.343),(.128,.116,.211),'bronze')
    section='Escapement'
    for i in [0,1]: cog((.21+i*.302),.318,1.824+i*.32,.522-.14*i,'gold',12)
    beam((-.558,0,1.963),(-.631,-.091,1.482),.112,'carbon')
    beam((-.631,-.091,1.482),(-.493,-.416,1.218),.148,'blue')
    hub(-.746,-.09,1.482,.127,-1)
    block((-.493,-.424,1.184),(.21,.184,.259),'carbon')
    beam((.536,0,2.034),(.709,-.123,1.572),.153,'carbon')
    beam((.709,-.123,1.572),(.682,-.541,1.742),.149,'gold')
    hub(.821,-.169,1.629,.137,1)
    # Large clockwork launcher and exposed flywheel
    x=.739
    for y,r,d,c in [(-.576,.205,.545,'slate'),(-.851,.265,.093,'bronze'),(-.957,.202,.175,'gold'),
                    (-1.26,.128,.517,'carbon'),(-1.138,.177,.062,'gold'),(-1.471,.18,.082,'gold'),
                    (-1.556,.162,.117,'slate'),(-1.626,.116,.03,'carbon'),(-1.65,.067,.02,'sun')]:
        disk((x,y,1.802),r,d,c,'y',12)
    for i in [-1,1]:
        beam((x+i*.13,-.99,1.849),(x+i*.13,-1.533,1.85),.021,'edge')
    block((x,-.822,2.017),(.126,.407,.155),'carbon')
    dial(x,-1.011,2.067,.082,'aqua')
    hub(x+.17,-.672,1.804,.293,1)
    section='The watchman'
    disk((0,0,2.217),.347,.173,'ox')
    for i in range(2):
        beam((-.222,.115,2.21+i*.062),(-.756,.347,2.206-i*.136),.109,'red',.093,6)
        beam((-.756,.347,2.206-i*.136),(-1.104+i*.142,.471,2.359-i*.394),.103,'red',.006,5)
    block((0,-.024,2.483),(.514,.51,.496),'carbon',.116)
    for i in [-1,0,1]: block((i*.086,-.292,2.367),(.042,.042,.093),'gold',.008)
    dial(-.075,-.301,2.547,.159,'aqua')
    block((.162,-.284,2.544),(.149,.022,.04),'sun',.009,(0,-14,0))
    for s in [-1,1]: hub(s*.232,-.003,2.523,.138,s)
    disk((0,0,2.726),.56,.061,'gold',n=24,r2=.537)
    disk((0,0,2.789),.547,.086,'carbon',n=24,r2=.31)
    disk((0,0,2.955),.326,.284,'blue',n=12,r2=.288)
    disk((0,0,2.876),.351,.102,'ox',n=12)
    disk((0,0,3.108),.304,.052,'gold',n=12)
    dial(0,-.317,2.926,.119,clock=True)
    blade(-.311,.014,2.915,-1,.625,'teal')

def amber():
    global section
    boots(.246,.85,'teal')
    section='Enamel mantle'
    loft([(0,0,.836,.635,.462),(0,0,1.018,.586,.432),(0,0,1.432,.308,.266),
          (0,0,1.901,.437,.332),(0,0,2.056,.336,.263)],'teal',12,.023)
    disk((0,0,1.435),.341,.118,'gold')
    for i in range(10):
        a=2*pi*i/10
        x=.514*sin(a); y=-.389*cos(a)
        block((x,y,1.048),(.239,.129,.579),'bone' if i%2==0 else 'jade',.049,(-31,0,a*180/pi))
        block((x*1.223,y*1.223,.864),(.178,.149,.08),'gold',.012,(-31,0,a*180/pi))
    for s in [-1,1]:
        fin([(0,1.479),(s*.492,1.918),(s*.322,2.039),(0,1.844)],-.309,.081,'bone',angle=s*.18)
        beam((s*.412,0,1.871),(s*.59,-.137,1.522),.127,'teal')
        disk((s*.439,-.014,1.902),.218,.188,'bone',n=10,r2=.117)
        disk((s*.439,-.014,1.824),.222,.057,'gold',n=10)
        hub(s*.663,-.137,1.522,.123,s)
    dial(0,-.327,1.711,.195)
    beam((-.59,-.137,1.522),(-.306,-.519,1.374),.131,'jade')
    block((-.293,-.528,1.384),(.189,.176,.165),'carbon')
    beam((.589,-.137,1.532),(.922,-.287,1.739),.135,'bone')
    block((.92,-.309,1.738),(.218,.189,.162),'bronze')
    section='Daybreak lens'
    x=.944; y=-.344
    beam((x,y,.119),(x,y,2.257),.047,'gold')
    for z in [.214,1.543,1.893,2.044]: disk((x,y,z),.092,.084,'carbon',n=8)
    disk((x,y,2.147),.154,.115,'gold',n=8,r2=.096)
    torus((x,y,2.529),.344,.041,'edge')
    for j in range(8):
        a=j*pi/4
        block((x+.339*sin(a),y,2.529+.339*cos(a)),(.107,.091,.194),'gold',.025,(0,j*45,0))
    for j in range(4):
        a=j*pi/2
        beam((x,y,2.529),(x+.32*sin(a),y,2.529+.32*cos(a)),.018,'bronze')
    dial(x,y,2.529,.217,'sun')
    section='Halo'
    cog(0,.274,2.36,.774,'gold',16)
    for j in range(8):
        a=j*pi/4
        beam((.27*sin(a),.266,2.36+.27*cos(a)),(.582*sin(a),.266,2.36+.582*cos(a)),.018,'edge')
    disk((0,0,2.017),.257,.157,'bronze',n=14)
    block((0,-.048,2.318),(.685,.559,.509),'carbon',.156)
    for s in (-1,1):
        hub(s*.332,-.008,2.308,.175,s)
        disk((s*.412,-.014,2.064),.062,.154,'edge',n=8,r2=.003)
        block((s*.132,-.342,2.327),(.078,.063,.147),'aqua',.032,(0,-s*5,0))
    disk((0,0,2.535),.49,.057,'edge',n=20)
    disk((0,0,2.631),.476,.163,'teal',n=20,r2=.242)
    disk((0,0,2.731),.25,.077,'gold',n=16)
    disk((0,0,2.871),.163,.229,'sun',n=10,r2=.135)
    disk((0,0,3.013),.214,.05,'gold',n=12)
    disk((0,0,3.108),.195,.16,'teal',n=10,r2=.014)
    for s in [-1,1]: beam((s*.162,0,2.723),(s*.14,0,3.019),.019,'carbon')
    block((0,-.408,2.57),(.164,.1,.164),'gold',.018,(0,45,0))
    block((0,-.462,2.57),(.081,.04,.081),'light',.01,(0,45,0))
    for s in [-1,1]:
        for j in range(3):
            beam((s*.16,.21,1.706),(s*(.56+.103*j),.406,1.815+.17*j),.094,'gold',.017,7)

for i,fn in enumerate([hound,guard,gunner,amber]):
    group=bpy.data.collections.new(fn.__name__)
    scene.collection.children.link(group)
    section=fn.__name__
    fn()
    # Keep editable parts in Blender and use one indexed GLB mesh for the standalone inspector.
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.update()
    for o in group.objects: o.select_set(True)
    bpy.context.view_layer.objects.active=group.objects[0]
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/(fn.__name__+'.blend')),compress=True)
    bpy.ops.object.join()
    bpy.ops.export_scene.gltf(filepath=str(OUT/(fn.__name__+'.glb')),export_format='GLB',use_selection=True,export_animations=False)
    bpy.data.objects.remove(bpy.context.active_object,do_unlink=True)
    bpy.data.collections.remove(group)
