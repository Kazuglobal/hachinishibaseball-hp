"""Bake the original centre fielder, with poses, to /tmp/catch-bake (Blender 4.3+).
Run: blender -b -t 5 -P scripts/render-catch-fielder.py
     CATCH_RENDER_POSES=0 CATCH_RENDER_TILE=576 CATCH_RENDER_OUT=/tmp/catch-poster blender -b -P scripts/render-catch-fielder.py
Pack: python3 scripts/pack-catch-fielder.py
All geometry, animation and materials below are original. No input assets needed.
"""
import bpy, math, os
from mathutils import Vector as V

TILE=int(os.environ.get("CATCH_RENDER_TILE", "160"))
OUT=os.environ.get('CATCH_RENDER_OUT','/tmp/catch-bake')
os.makedirs(OUT, exist_ok=True)
scene=bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene.render.engine='CYCLES'
scene.cycles.samples=28
scene.cycles.use_denoising=False
scene.cycles.seed=195
scene.cycles.max_bounces=6
scene.render.threads_mode='FIXED'
scene.render.threads=6
scene.render.resolution_x=scene.render.resolution_y=TILE
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX'
scene.world.color=(.13,.14,.16)

def aimed(o, target): o.rotation_euler=(V(target)-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(0,-8,4.1))
cam=bpy.context.object
cam.data.type='ORTHO'
cam.data.ortho_scale=3.1
aimed(cam,(0,0,.88))
scene.camera=cam
for pos, watts, tint, size in [
    ((3,-5,5.8),1230,(1,.86,.65),4.3),
    ((-3,-3,3.1),455,(.62,.78,1),4.5),
    ((2,4,6),760,(1,.72,.49),3.0)]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    lamp=bpy.context.object
    lamp.data.energy=watts;lamp.data.color=tint;lamp.data.shape='DISK';lamp.data.size=size
    aimed(lamp,(0,0,1))

hero=bpy.data.collections.new('Fielder')
scene.collection.children.link(hero)
def mat(name, rgb, rough=.65, grain=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    nt=m.node_tree;p=nt.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*rgb,1);p.inputs['Roughness'].default_value=rough
    if grain:
        tex=nt.nodes.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=137
        bump=nt.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.19;bump.inputs['Distance'].default_value=grain
        nt.links.new(tex.outputs['Fac'],bump.inputs['Height']);nt.links.new(bump.outputs['Normal'],p.inputs['Normal'])
    return m
jersey=mat('Cream cotton',(.72,.71,.65),.82,.015)
pants=mat('Warm grey twill',(.55,.58,.57),.86,.011)
navy=mat('Ink blue wool',(.012,.026,.061),.83,.013)
seam=mat('Blue stitching',(.065,.089,.137),.73)
white=mat('White thread',(.88,.88,.83))
capM=mat('Cap twill',(.016,.035,.067),.93,.008)
skin=mat('Skin',(.49,.258,.152),.62)
hair=mat('Short dark hair',(.024,.016,.014),.89)
leather=mat('Russet leather',(.267,.097,.029),.64,.012)
pocket=mat('Dark glove pocket',(.091,.039,.018),.94)
laces=mat('Laces',(.51,.302,.127),.7)
sole=mat('Rubber',(.026,.031,.035),.93)
shoe=mat('Blue cleats',(.023,.045,.081),.43)
eye=mat('Iris',(.045,.025,.014),.52)
idfont=None
try: idfont=bpy.data.fonts.load('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')
except RuntimeError: pass

def finish(obj, color):
    for c in list(obj.users_collection): c.objects.unlink(obj)
    hero.objects.link(obj)
    obj.data.materials.append(color)
    if obj.type=='MESH':
        for p in obj.data.polygons:p.use_smooth=True
    return obj

def mesh(name, verts, faces, color):
    d=bpy.data.meshes.new(name);d.from_pydata(verts,[],faces);d.update()
    obj=bpy.data.objects.new(name,d);hero.objects.link(obj)
    return finish(obj,color)

def ellipse(name,P,s, color, direction=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18,ring_count=12,location=P)
    obj=bpy.context.object;obj.name=name;obj.scale=s
    if direction is not None: obj.rotation_euler=direction.to_track_quat('Y','Z').to_euler()
    return finish(obj,color)

def loft(name, rings, color, T, segments=18):
    # rings: centre x,y,z + elliptical half width and half depth.
    pts=[T((x+rx*math.cos(i*2*math.pi/segments),y+ry*math.sin(i*2*math.pi/segments),z))
         for x,y,z,rx,ry in rings for i in range(segments)]
    build_faces(name, pts, segments, color)

def build_faces(name, pts, n, color):
    faces=[]
    for j in range(len(pts)//n-1):
        for i in range(n):
            k=j*n+i; l=j*n+(i+1)%n
            faces.append((k,l,l+n,k+n))
    faces.extend([tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))])
    return mesh(name,pts,faces,color)

def tube(name, rings, color, T, segments=13):
    pts=[]
    for j,(p,rx,ry) in enumerate(rings):
        a=(rings[min(len(rings)-1,j+1)][0]-rings[max(0,j-1)][0]).normalized()
        u=V((1,0,0))-a*a.x
        if u.length<.15:u=V((0,1,0))-a*a.y
        u.normalize();v=a.cross(u)
        for i in range(segments):
            t=i*2*math.pi/segments
            pts.append(T(p+rx*u*math.cos(t)+ry*v*math.sin(t)))
    return build_faces(name,pts,segments,color)

def text(content,T,offset,size,color,facing):
    cu=bpy.data.curves.new('Jersey insignia','FONT')
    cu.body=content
    if idfont:cu.font=idfont
    cu.align_x='CENTER';cu.align_y='CENTER';cu.size=size;cu.extrude=.0009
    o=bpy.data.objects.new('Number',cu);hero.objects.link(o)
    o.location=T(offset)
    normal=(T((0,facing,0))-T((0,0,0))).normalized()
    # give text the model's own up axis, so the number follows a leaning body
    up=(T((0,0,1))-T((0,0,0))).normalized()
    from mathutils import Matrix
    right=up.cross(normal).normalized()
    o.rotation_euler=Matrix((right,up,normal)).transposed().to_euler()
    cu.materials.append(color)

def render(i, group, t, orientation=0):
    for obj in list(hero.objects):
        bpy.data.objects.remove(obj,do_unlink=True)
    move=group=='run';jump=group=='jump';dive=group=='dive';catch=group=='secure';ready=group=='ready'
    wave=math.sin(2*math.pi*t) if move else 0
    beat=math.cos(4*math.pi*t) if move else 0
    lift=max(0,math.sin(math.pi*t))
    squat=.054 if ready else 0.13 if group=='set' else 0.032
    if move:squat=.051-.031*beat
    if dive:squat=.06
    tilt=.25 if move else .14 if group=='set' else .04
    if dive:tilt=1.53 * (min(1,t/.37) if t<.37 else max(0,1-max(0,t-.62)*2.67))
    if jump:tilt=-.04
    bank=.08*wave if move else 0
    crouch=squat+.43*min(t/.6,1) if dive else squat+(.017*lift if jump else 0)
    bodyZ=.93-crouch
    c,s=math.cos(orientation),math.sin(orientation)
    def T(vec):
        x,y,z=vec
        return V((c*x-s*y,s*x+c*y,z))
    def torso(p):
        x,y,z=p
        z-=.93
        a=math.cos(tilt);b=math.sin(tilt)
        y,z=y*a+z*b,z*a-y*b
        return T((x+bank*z,y,z+bodyZ))
    # Fitted jersey over realistic tapered torso.
    loft('Jersey',[
        (0,0,.894,.13,.085),(0,0,.94,.159,.114),(0,0,.997,.154,.11),
        (0,0,1.066,.155,.111),(0,.008,1.14,.163,.116),(0,.01,1.22,.187,.124),
        (0,.006,1.295,.206,.122),(0,.002,1.367,.215,.112),(0,-.001,1.428,.207,.097),
        (0,-.001,1.478,.158,.082),(0,-.003,1.51,.089,.066),(0,-.003,1.508,.063,.051)],
        jersey,torso,24)
    loft('Collar',[(0,-.001,1.498,.09,.066),(0,-.001,1.513,.086,.065),(0,-.005,1.519,.073,.055)],navy,torso)
    loft('Belt',[(0,0,.928,.145,.106),(0,0,.94,.16,.114),(0,0,.973,.155,.11)],navy,torso)
    loft('Belt back',[(0,-.012,.935,.145,.110),(0,-.014,.95,.15,.116),(0,-.013,.975,.146,.111)],navy,torso)
    ellipse('Belt buckle',torso((0,.111,.956)),(.027,.014,.014),laces,T((0,1,0)))
    tube('Jersey placket',[(V((0,.122,z)),r,.0018) for z,r in [(1.005,.003),(1.14,.003),(1.25,.003),(1.35,.003),(1.47,.003)]],white,torso,6)
    for z,y in [(1.043,.115),(1.153,.126),(1.245,.132),(1.355,.12),(1.45,.105)]:
        ellipse('Buttons',torso((0,y,z)),(.004,.003,.004),white,T((0,1,0)))
    text('8',torso,(0,-.137,1.225),.30,navy,-1)
    text('NISHI',torso,(0,.135,1.295),.107,navy,1)
    # Neck and head; front / reverse versions therefore also read in profile and retreat.
    def head(p):
        x,y,z=p; a=.32 if ready or jump else .17 if catch or group=='set' else .02
        zz=z-1.536
        return torso((x,y*math.cos(a)-zz*math.sin(a),1.536+zz*math.cos(a)+y*math.sin(a)))
    loft('Neck',[(0,-.008,1.474,.059,.06),(0,-.001,1.581,.061,.056),(0,0,1.609,.065,.061)],skin,torso)
    headRings=[
        (0,.016,1.548,.039,.043),(0,.017,1.565,.061,.065),
        (0,.009,1.594,.077,.076),(0,.006,1.636,.083,.086),(0,.003,1.677,.083,.092),
        (0,-.009,1.72,.08,.086),(0,-.01,1.756,.055,.052),(0,-.009,1.776,.027,.032)]
    loft('Face and jaw',headRings,skin,head,22)
    loft('Hairline',[(0,-.036,1.61,.056,.055),(0,-.042,1.645,.074,.068),(0,-.029,1.685,.085,.075),
         (0,-.014,1.72,.084,.091),(0,-.014,1.757,.062,.069)],hair,head)
    for side in [-1,1]:
        ellipse('Ear',head((side*.083,.004,1.622)),(.018,.014,.028),skin,T((0,1,0)))
        ellipse('Eye contour',head((side*.033,.083,1.644)),(.013,.009,.004),eye,T((0,1,0)))
    ellipse('Nose',head((0,.093,1.621)),(.018,.022,.021),skin,T((0,1,0)))
    loft('Six panel baseball cap',[(0,-.003,1.674,.086,.095),(0,0,1.696,.098,.1),
      (0,-.004,1.72,.099,.099),(0,-.008,1.763,.091,.088),(0,-.01,1.801,.061,.065),
      (0,-.01,1.814,.017,.019)],capM,head,24)
    ellipse('Cap button',head((0,-.01,1.816)),(.011,.009,.007),navy)
    for side in [-1,1]:
        tube('Crown seam',[(V((side*x,-.015,z)),.002,.002) for x,z in [(.099,1.716),(.096,1.747),(.074,1.78),(.039,1.805),(.012,1.815)]],seam,head,6)
    # Slightly rolled, topstitched cap visor.
    P=[]
    for offset in (0,.007):
        for j in range(2):
            for k in range(13):
                v=(k-6)/6
                P.append(head((v*(.089+j*.009), .052+j*.082*(1-v*v*.72), 1.687-.026*v*v-.01*j+offset)))
    F=[]
    for k in range(12):
        for j in (0,26): F.append((j+k,j+k+1,j+k+14,j+k+13))
        F.append((13+k,14+k,40+k,39+k))
    mesh('Curved brim',P,F,capM)
    # Thigh and calf are tapered and bent independently around knee on every pose.
    for side in [-1,1]:
        phase=2*math.pi*t+(0 if side>0 else math.pi)
        x=side*(.093 if move else .135)
        ankle=V((x,0,.066))
        knee=V((x+.018*side,.115,.46-.5*crouch))
        hip=V((side*.091,-.025 if dive else 0,bodyZ-.024))
        if move:
            swing=math.sin(phase)
            toe=math.cos(phase)
            ankle.y=.414*swing
            ankle.z=.058+.327*max(0,toe)
            knee.y=.14+.224*swing+.11*max(0,toe)
            knee.z=.463+.065*max(0,toe)-crouch*.44
        elif jump:
            ankle.y=.04+side*.14*lift; ankle.z+=lift*(.096 if side<0 else .25)
            knee.y+=lift*.14; knee.z+=lift*.077
        elif dive:
            ankle.x=.12*side;ankle.y= -.1-tilt*.38+side*.05
            ankle.z=.067+t*.21+side*.034; knee.y= -.27-tilt*.18+side*.04
            knee.z=.27-.1*t+side*.025
        crotch=hip.lerp(knee,.22);thigh=hip.lerp(knee,.48)
        calf=knee.lerp(ankle,.42);cuff=knee.lerp(ankle,.69)
        tube('Pants',[(hip,.106,.104),(crotch,.103,.098),(thigh,.082,.082),
          (knee,.061,.068),(calf,.065,.065),(cuff,.051,.055)],pants,T,18)
        tube('Pants seam',[(hip+V((side*.092,-.038,.014)),.006,.006),
            (thigh+V((side*.076,-.03,0)),.005,.005),
            (knee+V((side*.054,-.025,0)),.005,.005),
            (calf+V((side*.059,-.024,0)),.005,.005),
            (cuff+V((side*.047,-.012,0)),.003,.003)],navy,T,7)
        sock=knee.lerp(ankle,.58)
        tube('Socks',[(sock,.058,.06),(cuff,.05,.055),(cuff.lerp(ankle,.59),.045,.046),(ankle,.044,.046)],navy,T)
        center=ankle+V((.007*side,.055,-.017))
        ellipse('Cleat sole',T((center.x,center.y,center.z-.025)),(.056,.128,.017),sole,T((0,1,0)))
        ellipse('Cleat upper',T(center),(.053,.12,.042),shoe,T((0,1,0)))
        ellipse('Toe box',T(center+V((0,.055,-.003))),(.055,.075,.035),shoe,T((0,1,0)))
        for j in range(3):
            tube('Shoelaces',[(center+V((x,.009*j,.038-.003*j)),.002,.002) for x in (-.023,.025)],white,T,6)
    # Upper sleeves taper over elbow pads; forearms and wrists follow glove path.
    for side in [-1,1]:
        glove=side<0
        shoulder=V((side*.181,.008,1.422))
        elbow=V((side*.276,.04,1.20))
        wrist=V((side*.199,.228,1.277))
        if move:
            elbow.y+=(-.17*wave if glove else .17*wave)
            wrist.y+=(-.204*wave if glove else .204*wave)
            elbow.x=side*.261
            wrist.x=side*.222
            wrist.z+=.08*wave*side
        if ready:
            wrist=V((side*.227,.25,1.33 + (.27 if glove else 0)))
            elbow=V((side*.277,.12,1.30+(.08 if glove else 0)))
        elif group=='set':
            wrist=V((side*.225,.24,1.472+(.32*t if glove else .082*t)))
            elbow=V((side*.24,.13,1.305+(.185*t if glove else .085*t)))
        elif jump:
            wrist=V((side*.146,.169,1.419+(.51 if glove else .39)*lift))
            elbow=V((side*.262,.05,1.293+(.31 if glove else .25)*lift))
        elif dive:
            extend=min(1,.19+t*2.8)
            wrist=V((side*.17,.023,1.52+.50*extend))
            elbow=V((side*.258,.026,1.34+.31*extend))
        elif catch:
            p=math.sin(t*math.pi*.5)
            elbow=V((side*(.25 if glove else .226),.11,1.461-.161*p))
            wrist=V((side*(.17-.065*p if glove else .105),.157,1.735-.279*p))
        tube('Raglan sleeve',[(shoulder,.103,.094),(shoulder.lerp(elbow,.3),.093,.081),
             (shoulder.lerp(elbow,.63),.073,.069),(shoulder.lerp(elbow,.83),.068,.067)],jersey,torso)
        tube('Cuff piping',[(shoulder.lerp(elbow,u),.070,.067) for u in [.77,.82,.858]],navy,torso)
        top=shoulder.lerp(elbow,.82)
        tube('Compression sleeve',[(top,.064,.059),(elbow,.059,.051),
             (elbow.lerp(wrist,.32),.056,.046),(elbow.lerp(wrist,.65),.042,.036)],navy,torso)
        tube('Wrist',[(elbow.lerp(wrist,.64),.041,.035),(elbow.lerp(wrist,.85),.034,.033),(wrist,.032,.034)],skin,torso)
        n=(wrist-elbow).normalized()
        lateral=n.cross(V((0,-1,0))).normalized()
        face=n.cross(lateral).normalized()
        def mitt(u,v,d=0):
            return wrist+n*v+lateral*u+face*d
        if glove:
            clasp=group=='secure' or dive and t>.44
            curve=.035 if clasp else .018
            if clasp:
                ellipse('Secured baseball',torso(mitt(.014,.097,-.027)),(.037,.037,.037),white)
            ellipse('Glove heel',torso(mitt(0,.04)),(.079,.062,.036),leather,T((0,1,0)))
            for ix in range(4):
                u=(ix-1.5)*.041
                length=(.116+.018*(1-abs(ix-1.7)/2))
                tube('Glove finger',[(mitt(u,.039),.031,.032),(mitt(u*1.1,length*.69,.007),.027,.025),
                     (mitt(u*1.35,length,curve),.022,.019),(mitt(u*1.3,length+.012,curve),.011,.012)],leather,torso)
                tube('Finger lace',[(mitt(u-.021,length*.78,-.02),.0032,.0032),
                    (mitt(u,length*.83,-.026),.0036,.0036),(mitt(u+.022,length*.8,-.022),.0032,.0032)],laces,torso,6)
            tube('Glove thumb',[(mitt(.061,.036),.044,.036),(mitt(.087,.075,.008),.035,.032),
                (mitt(.077,.132,curve+.008),.022,.019),(mitt(.064,.143,curve+.01),.008,.009)],leather,torso)
            tube('Glove web',[(mitt(.048,.066,.012),.031,.024),(mitt(.046,.112,.02),.034,.02),
                (mitt(.048,.136,.032),.021,.014)],pocket,torso)
        else:
            for ix in range(4):
                u=(ix-1.5)*.013
                tube('Finger',[(mitt(u,0),.011,.011),(mitt(u,.039-abs(u)*.54,.016),.009,.01),
                   (mitt(u,.052-abs(u)*.61,.031),.007,.008)],skin,torso,7)

    scene.render.filepath=f'{OUT}/{i:03}.png'
    bpy.ops.render.render(write_still=True)
    print(f'POSE {i} {group}',flush=True)
    for bank in (bpy.data.meshes,bpy.data.curves):
        for data in list(bank):
            if not data.users:bank.remove(data)

poses=([('ready',0,0)] + [('set',k/4,0) for k in range(5)] +
       [('run',k/8,yaw) for yaw in (0,-math.pi/2,math.pi/2,math.pi) for k in range(8)] +
       [('jump',k/7,0) for k in range(8)] +
       [('dive',k/7,yaw) for yaw in (-math.pi/2,math.pi/2) for k in range(8)] +
       [('secure',k/5,0) for k in range(6)])
selection=os.environ.get('CATCH_RENDER_POSES')
for i,(pose,t,yaw) in enumerate(poses):
    if selection and i not in [int(v) for v in selection.split(',')]:continue
    render(i,pose,t,yaw)
