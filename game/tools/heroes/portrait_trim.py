"""Close-up hardware for the portrait rigs. These parts are too small at gameplay scale."""
from math import pi, sin, cos
from hero_rig import box, cyl, gear, ball, plate_arc


def engrave(hid, rig):
    add = rig.add

    def wheel(bone, center, size, face='z', teeth=10):
        x,y,z=center
        def point(depth):
            return (x+depth,y,z) if face=='x' else (x,y,z+depth)
        add(bone, cyl(size,.023,center,face,'ink'))
        add(bone, gear(size*.83,.011,teeth,point(.014),axis=face,col='brass'))
        add(bone, cyl(size*.23,.024,point(.028),face,'brass_hi',seg=6))

    def eye(origin, radius, axis='x'):
        x,y,z=origin
        def point(a):
            return (x+radius*a,y,z) if axis=='x' else (x,y,z+radius*a)
        for r,d,col in [(1.2,0,'ink'),(1.06,.24,'brass'),(.89,.31,'ink'),(.76,.39,'amber'),(.36,.48,'ink')]:
            add('head',cyl(r*radius,.18*radius,point(d),axis,col,seg=24))
        v=list(point(.59))
        v[1]+=.29*radius
        v[2 if axis=='x' else 0]+=.23*radius
        add('head', ball(radius*.19,v,'ivory'))

    def pins(bone, line, size=.008):
        for p in line:
            add(bone,ball(size,p,'brass_hi',seg=8))

    def vent(bone,x,y,w,n=5):
        add(bone,box(.018,w*.39,w,(x,y,0),'ink'))
        for j in range(n):
            add(bone,box(.014,w*.34,w*.085,(x+.01,y,w*((j+.5)/n-.5)),'brass'))

    if hid==0:
        eye((.054,.022,.09),.039,'z')
        wheel('head',(-.031,.006,.082),.051)
        add('head',box(.128,.012,.11,(.131,.019,0),'brass'))
        for j in range(3):
            add('head',box(.01,.041,.116,(.108+j*.029,-.006,0),'iron_dk'))
        for side,sign in [('R',1),('L',-1)]:
            add('ear'+side,box(.032,.091,.016,(-.01,.051,.008*sign),'wine'))
            add('head',cyl(.013,.053,(.15,-.052,.046*sign),col='ivory',r2=.002)
                .xf(rot=(0,0,180),t=(.3,-.104,0)))
        add('neck',cyl(.112,.071,(0,.003,0),col='wine'))
        wheel('upFR',(0,0,.058),.085)
    elif hid==1:
        wheel('head',(0,.012,.103),.048)
        vent('head',.111,.001,.092)
        add('head',box(.067,.014,.176,(.095,.056,0),'brass'))
        pins('chest',[(.237*cos(a),.528,.237*sin(a)) for a in [j*pi/12 for j in range(12)]],.011)
    elif hid in (2,3):
        z=.062 if hid==2 else .067
        y=.065 if hid==2 else .031
        eye((z+.012,y,.023),.032 if hid==2 else .04)
        wheel('head',(-.013,y,z+.003),.037)
        vent('head',z,y-.041,.062)
        add('chest',cyl(.092,.029,(0,.491 if hid==2 else .37,0),col='wine'))
        if hid==2:
            wheel('head',(.088,.156,0),.026,'x')
            pins('chest',[(x,.47,.124) for x in [-.062,0,.062]])
        else:
            add('head',cyl(.046,.113,(0,.156,0),col='amber'))
            for y in (.094,.203,.261):
                add('head',cyl(.116,.014,(0,y,0),col='brass'))
    elif hid==5:
        for z in (-.16,.16):
            eye((.14,.12,z),.061)
        for j in range(6):
            add('head',box(.019,.12,.019,(.094,-.063,-.169+j*.068),'ink'))
        pins('head',[(.16,.033,z) for z in (-.214,-.151,.151,.214)],.016)
        wheel('upFR',(0,0,.11),.092)
    elif hid==11:
        eye((.34,.11,0),.087)
        for x in (-.13,.061):
            wheel('head',(x,.108,.135),.069,teeth=7)
        pins('head',[(x,y,.122) for x in (-.194,.187) for y in (.018,.203)])
        add('chest',cyl(.15,.045,(0,.349,0),col='wine'))
    elif hid==12:
        for z in (-.108,.108):
            eye((.051,.047,z),.041)
        for j in range(3):
            add('head',box(.017,.014,.215,(.16+.055*j,.036,0),'iron_dk'))
        wheel('jaw',(.042,-.038,.126),.071)
        pins('head',[(.08+.071*j,-.018,.124) for j in range(5)],.012)
        vent('head',.385,-.02,.176)
    elif hid==14:
        for z in (-.13,.13):
            eye((.194,.036,z),.047)
        wheel('head',(.015,.041,.278),.138,'x',12)
        wheel('head',(.216,.122,0),.066,'x')
        for j in range(3):
            for y in (-.026,-.068):
                add('tube'+str(j),cyl(.081-.009*j,.014,(0,y,0),col='iron_dk'))
    else:
        length,width,y={
            4:(.25,.24,0),6:(.19,.21,.09),7:(.24,.2,0),8:(.24,.29,.09),
            9:(.3,.35,-.045),10:(.25,.26,.09),13:(.25,.26,.09),15:(.261,.32,.103)
        }[hid]
        x=length/2
        wheel('head',(-.033,y-.009,width/2+.005),.071 if hid!=6 else .056)
        pins('head',[(i,y+.061,width/2+.017) for i in (-x+.016,x-.016)])
        add('head',box(.032,.022,width*.99,(x+.021,y-.032,0),'ink'))
        if hid not in (9,7):
            vent('head',x+.004,y-.067,width*.54)
        if hid in (6,10):
            eye((x+.032,y,.041),.047)
        if hid==4:
            for j in range(3):
                add('body',cyl(.348-j*.052,.024,(-.04,.187+j*.063,0),col='brass'))
        elif hid==6:
            rig.bones['staff'][1][2]+=.075
            add('head',cyl(.125,.048,(0,.222,0),col='wine'))
            wheel('head',(.126,.231,0),.033,'x')
        elif hid==7:
            for side in (-1,1):
                add('head',plate_arc(.164,.019,-20,211,.008,col='iron_dk',seg=16)
                    .xf(rot=(90,side*19,0),t=(-.124,.04,side*.207)))
            add('neck',cyl(.109,.068,(0,.136,0),col='wine'))
        elif hid==8:
            wheel('armR',(0,.019,.171),.111)
            wheel('chest',(.238,.205,0),.091,'x')
            pins('handR',[(.151,.082,z) for z in (-.11,0,.11)],.022)
        elif hid==9:
            for side in (-1,1):
                add('head',cyl(.032,.031,(.241,-.123,.084*side),'x','ink'))
            add('head',plate_arc(.067,.02,32,332,.021,col='brass_hi',seg=18)
                .xf(rot=(0,0,90),t=(.257,-.201,0)))
            wheel('body',(.217,.24,0),.097,'x')
        elif hid==10:
            add('head',cyl(.153,.038,(0,.181,0),col='brass'))
            for i in range(3):
                add('chest',cyl(.184,.018,(0,.307-.058*i,0),col='wine'))
        elif hid==13:
            wheel('head',(.169,.237,0),.046,'x')
            pins('chest',[(.157,.359,z) for z in (-.34,-.26,.26,.34)],.014)
            for j in range(3):
                add('lamp'+str(j),cyl(.038,.032,(.052,0,0),'x','amber'))
        elif hid==15:
            wheel('chest',(.232,.211,0),.117,'x',12)
            for side in 'RL':
                wheel('arm'+side,(.201,0,0),.116,'x',8)
                pins('arm'+side,[(.236*cos(a),-.087,.236*sin(a)) for a in [j*pi/4 for j in range(8)]],.019)
            add('head',box(.016,.079,.049,(.194,.204,0),'ivory'))
            for j in range(3):
                add('chest',box(.024,.045,.476,(.227,.125+j*.083,0),'wine'))
