"""Bake the original centre fielder, with poses, to /tmp/catch-bake (Blender 4.3+).
Run: blender -b -t 5 -P scripts/render-catch-fielder.py
     CATCH_RENDER_POSES=0 CATCH_RENDER_TILE=576 CATCH_RENDER_OUT=/tmp/catch-poster blender -b -P scripts/render-catch-fielder.py
Pack: python3 scripts/pack-catch-fielder.py
For alternate kits export CATCH_UNIFORM=pinstripe, gray-red, or classic-pinstripe
before all three commands. Omit CATCH_RENDER_OUT for both passes: the kit
and tile size select their own paths to prevent mixing the atlases.
For the infield broadcast set CATCH_SEQUENCE=diamond and run once per
CATCH_UNIFORM (classic, gray-red, classic-pinstripe), then pack-diamond.mjs.
For CPU uniforms render maruta, komaru, ichiko and seiai. Pack a subset with
node scripts/pack-diamond.mjs --rivals ichiko seiai, or omit the names for all.
Set CATCH_CJK_FONT if a Japanese font is not installed in a default location.
All geometry, animation and materials below are original. No input assets needed.
"""
import bpy, math, os, json, tempfile
from mathutils import Vector as V, Matrix
from math import sin, cos, pi

DIAMOND=os.environ.get('CATCH_SEQUENCE')=='diamond'
TILE=160 if DIAMOND else int(os.environ.get("CATCH_RENDER_TILE", "224"))
UNIFORM = os.environ.get('CATCH_UNIFORM', 'classic')
RIVAL = UNIFORM in ('maruta', 'komaru', 'ichiko', 'seiai')
assert UNIFORM in ('classic', 'pinstripe', 'gray-red', 'classic-pinstripe') or (DIAMOND and RIVAL)
SUFFIX = '' if UNIFORM == 'classic' else '-' + UNIFORM
OUT=os.environ.get('CATCH_RENDER_OUT', ('/tmp/catch-poster' if TILE > 256 else '/tmp/catch-bake') + SUFFIX)
if DIAMOND:
    OUT=os.path.join(os.environ.get('CATCH_RENDER_OUT',os.path.join(tempfile.gettempdir(),'diamond')),UNIFORM)
os.makedirs(OUT, exist_ok=True)
scene=bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene.render.engine='CYCLES'
scene.cycles.samples=64 if TILE > 256 else 24
if DIAMOND:
    scene.cycles.samples=int(os.environ.get("DIAMOND_SAMPLES","20"))
scene.cycles.use_denoising=False
scene.cycles.seed=195
scene.cycles.max_bounces=4
scene.render.threads_mode='FIXED'
scene.render.threads=6
scene.render.resolution_x=scene.render.resolution_y=TILE
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX'
scene.world.color=(.10,.12,.16)

def aimed(o, target): o.rotation_euler=(V(target)-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(0,-8,4.1))
cam=bpy.context.object
cam.data.type='ORTHO'
cam.data.ortho_scale=3.1
aimed(cam,(0,0,.88))
scene.camera=cam
for pos, watts, tint, size in [
    ((3,-5,5.8),900,(1,.78,.55),3.5),
    ((-3,-3,3.1),400,(.53,.72,1),4.0),
    ((2,4,6),1650,(1,.75,.48),2.5)]:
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
jersey=mat('Cream cotton',(.74,.74,.67),.82,.005)
pants=mat('Warm grey twill',(.63,.65,.64),.86,.004)
navy=mat('Ink blue wool',(.012,.026,.061),.83,.013)
seam=mat('Blue stitching',(.065,.089,.137),.73)
white=mat('White thread',(.88,.88,.83))
capM=mat('Cap twill',(.016,.035,.067),.93,.008)
skin=mat('Skin',(.47,.216,.113),.62)
hair=mat('Short dark hair',(.024,.016,.014),.89)
leather=mat('Russet leather',(.22,.069,.014),.65,.006)
pocket=mat('Dark glove pocket',(.091,.039,.018),.94)
laces=mat('Laces',(.51,.302,.127),.7)
sole=mat('Rubber',(.026,.031,.035),.93)
shoe=mat('Blue cleats',(.023,.045,.081),.43)
eye=mat('Iris',(.045,.025,.014),.52)
accent=mat('Champagne braid',(.72,.44,.13))
lip=mat('Mouth',(.22,.065,.034))
# Cloth-space thread pattern. The U coordinate wraps each cross-section,
# so the thin lines follow the tapered legs and shoulders even mid-dive.
def striped(name, repeats, base=(.81,.82,.85), line=(.009,.023,.061), width=.132):
    m = mat(name, base, .82, .005)
    nt=m.node_tree
    uv=nt.nodes.new('ShaderNodeTexCoord')
    split=nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(uv.outputs['UV'],split.inputs[0])
    previous=split.outputs['X']
    for operation,value in [('MULTIPLY',repeats),('FRACT',0),('LESS_THAN',width)]:
        op=nt.nodes.new('ShaderNodeMath')
        op.operation=operation
        nt.links.new(previous,op.inputs[0])
        op.inputs[1].default_value=value
        previous=op.outputs[0]
    mix=nt.nodes.new('ShaderNodeMixRGB')
    mix.inputs[1].default_value=(*base,1)
    mix.inputs[2].default_value=(*line,1)
    nt.links.new(previous,mix.inputs[0])
    nt.links.new(mix.outputs[0],nt.nodes['Principled BSDF'].inputs['Base Color'])
    return m

ink=navy
brim=capM
braid=accent
piping=navy
capSeam=seam
sleeve=jersey
if UNIFORM=='pinstripe':
    jersey=striped('Pinstripe poplin',32)
    pants=striped('Pinstripe pants',16)
    sleeve=striped('Short sleeve',16)
    braid=white
elif UNIFORM=='classic-pinstripe':
    # Daylight-white twill and fine dusty-navy threads. All source colours
    # are material parameters, not pixels sampled from the supplied photo.
    poplin = (.89,.91,.94)
    thread = (.044,.065,.119)
    jersey=striped('Classic pinstripe shirt',40,poplin,thread,.117)
    pants=striped('Classic pinstripe trousers',23,poplin,thread,.113)
    sleeve=striped('Plain-hem striped sleeves',19,poplin,thread,.11)
    braid=mat('White hem',poplin,.87,.004)
    piping=pants
    ink=mat('Reference kit navy',(.020,.027,.052),.84,.007)
    crest_ink=mat('Navy chest embroidery',(.032,.045,.085),.84,.003)
    capM=brim=mat('Dark navy cap',(.022,.032,.054),.89,.006)
    capSeam=mat('Navy seam',(.031,.046,.076),.88)
    buckle=mat('Matte metal belt buckle',(.14,.16,.18),.49)
    leather=mat('Sand glove leather',(.43,.255,.109),.72,.005)
    laces=mat('Glove lacing',(.60,.42,.205),.83)
elif UNIFORM=='gray-red':
    jersey=mat('Pearl grey',(.42,.44,.48),.82,.005)
    pants=mat('Grey twill',(.39,.409,.44),.85,.004)
    sleeve=jersey
    ink=mat('Crimson trim',(.397,.009,.032),.82,.01)
    capM=mat('Scarlet crown',(.385,.012,.037),.93,.008)
    capSeam=mat('Red thread',(.57,.03,.05),.79)
    braid=white
    piping=pants
elif RIVAL:
    twill,glove,letter = {
        'maruta': ((.50,.555,.63),(.32,.044,.016),'A'),
        'komaru': ((.91,.849,.704),(.26,.024,.025),'K'),
        'ichiko': ((.63,.655,.71),(.033,.031,.038),'H'),
        'seiai':  ((.91,.889,.817),(.27,.056,.032),'S'),
    }[UNIFORM]
    silver = UNIFORM in ('maruta','ichiko')
    sleeve=jersey=mat('Road shirt',twill,.83,.005)
    piping=pants=mat('Road trousers',twill,.88,.003)
    ink=mat('Midnight undershirt',(.014,.024,.072) if silver else (.012,.014,.043),.86)
    capM=mat('Navy crown',(.015,.025,.055),.88,.006)
    capSeam=mat('Navy thread',(.026,.037,.075),.87)
    wine=mat('Cardinal thread',(.48,.018,.049) if silver else (.22,.009,.031),.8)
    brim=wine if UNIFORM=='komaru' else capM
    cap_thread=white if UNIFORM=='seiai' else accent
    if UNIFORM=='ichiko':
        cap_thread=mat('Vermilion thread',(.84,.08,.045),.76)
        green=mat('Green thread',(.012,.42,.25),.82)
    leather=mat('Glove leather',glove,.71,.005)
    shoe=mat('Light cleats',(.79,.8,.78),.49)
if DIAMOND:
    helmet = mat('Batting shell',(.007,.021,.048),.24)
idfont=None
font_path='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
if os.path.isfile(font_path):
    try: idfont=bpy.data.fonts.load(font_path)
    except RuntimeError: pass

if UNIFORM=='seiai':
    candidates=[os.environ.get('CATCH_CJK_FONT',''), 'C:/Windows/Fonts/yumindb.ttf',
        '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc',
        '/System/Library/Fonts/ヒラギノ明朝 ProN.ttc']
    font_path=next((f for f in candidates if os.path.isfile(f)),None)
    if not font_path: raise RuntimeError('Set CATCH_CJK_FONT to a Japanese font file')
    idfont=bpy.data.fonts.load(font_path)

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

def oval(name, p, radii, color, transform):
    # Transform every vertex, so the same local basis rotates both the palm
    # and fingers, both the foot and spikes, or both the eyes and the head.
    def point(q):
        return transform(V(p) + V(q))
    rx, ry, rz = radii
    return loft(name, [(0,0,rz*sin(a),rx*cos(a),ry*cos(a))
                       for a in [(j/10-.5)*3.13 for j in range(11)]], color, point, 16)

def loft(name, rings, color, T, segments=18):
    # rings: centre x,y,z + elliptical half width and half depth.
    pts=[T((x+rx*math.cos(i*2*math.pi/segments),y+ry*math.sin(i*2*math.pi/segments),z))
         for x,y,z,rx,ry in rings for i in range(segments)]
    return build_faces(name, pts, segments, color)

def build_faces(name, pts, n, color):
    faces=[]
    for j in range(len(pts)//n-1):
        for i in range(n):
            k=j*n+i; l=j*n+(i+1)%n
            faces.append((k,l,l+n,k+n))
    faces.extend([tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))])
    obj=mesh(name,pts,faces,color)
    if UNIFORM in ('pinstripe','classic-pinstripe') and color in (jersey,pants,sleeve):
        uv=obj.data.uv_layers.new(name='Cloth')
        for j in range(len(faces)-2):
            a=(j%n)/n
            b=a+1/n
            for k,u in enumerate((a,b,b,a)):
                uv.data[4*j+k].uv=(u,0)
        for k in range(2*n):
            uv.data[4*(len(faces)-2)+k].uv=(.03,0)
    return obj

def tube(name, rings, color, T, segments=13):
    pts=[]
    u=V((1,0,0))
    for j,(p,rx,ry) in enumerate(rings):
        a=(rings[min(len(rings)-1,j+1)][0]-rings[max(0,j-1)][0]).normalized()
        u=u-a*a.dot(u)
        if u.length<.15:u=a.orthogonal()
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
    right=up.cross(normal).normalized()
    o.rotation_euler=Matrix((right,up,normal)).transposed().to_euler()
    cu.materials.append(color)

# Same local contour as CLASSIC_PINSTRIPE_MARK in player-art.ts, with the
# quadratic segments subdivided; baking never reads the photograph.
CLASSIC_CREST = [
    (-5.85, -3.05),(-3.95, -4.53),(-4.0211, -3.0478),(-3.4611, -1.8544),(-2.27, -0.95),
    (-2.3733, -2.6367),(-2.8833, -4.0967),(-3.8, -5.33),(-3.0389, -5.9878),(-2.1689, -6.4811),
    (-1.19, -6.81),(-0.17, -1.36),(0.2511, -1.4311),(0.6211, -1.5644),(0.94, -1.76),
    (0.13, -6.95),(0.3889, -6.5767),(0.6189, -6.0433),(0.82, -5.35),(1.51, -3.59),
    (1.23, -5.66),(2.2944, -5.0478),(3.2611, -4.6644),(4.13, -4.51),(3.3, -3.4167),
    (2.77, -2.1233),(2.54, -0.63),(3.28, 1.2511),(4.5133, 2.7078),(6.24, 3.74),
    (5.4456, 4.0744),(4.8756, 4.5178),(4.53, 5.07),(3.9711, 4.0111),(3.2944, 3.0744),
    (2.5, 2.26),(2.72, 3.82),(3.09, 4.48),(3.5733, 5.0333),(4.17, 5.48),
    (1.82, 5.79),(1.8267, 4.6444),(1.6067, 3.3411),(1.16, 1.88),(0.16, 1.89),
    (0.0456, 3.5289),(0.2489, 4.8589),(0.77, 5.88),(-0.0533, 5.9922),(-0.91, 6.2222),
    (-1.8, 6.57),(-1.5689, 5.0456),(-1.6756, 3.5256),(-2.12, 2.01),(-2.77, -0.14),
    (-3.27, -0.29),(-3.24, 3.62),(-3.3378, 4.6956),(-3.5778, 5.5622),(-3.96, 6.22),
    (-4.5411, 5.7833),(-5.1644, 5.4867),(-5.83, 5.33),(-5.1578, 4.3478),(-4.6744, 3.0278),
    (-4.38, 1.37),(-4.3922, -0.3078),(-4.8822, -1.7811),(-5.85, -3.05),
]

def crest(transform, cx, cz, size, color, rings, bias):
    from mathutils.geometry import tessellate_polygon
    contour = [V((-x*size, -y*size, 0)) for x,y in CLASSIC_CREST[:-1]]
    def stitch(p):
        # Use the same elliptical cloth cross-sections as loft() so neither
        # pivoting a shoulder nor curving around the cap buries the mark.
        x,z = cx+p.x,cz+p.y
        for a,b in zip(rings,rings[1:]):
            if a[2]<=z<=b[2]:
                u=(z-a[2])/(b[2]-a[2])
                ox,oy,_,rx,ry=[mix(v,w,u) for v,w in zip(a,b)]
                y=oy+ry*math.sqrt(max(0,1-((x-ox)/rx)**2))
                return transform((x,y+bias,z))
        raise ValueError('Embroidered mark extends beyond the cloth')
    verts = [stitch(p) for p in contour]
    faces = [tuple(tri) for tri in tessellate_polygon([contour])]
    mesh('Classic kit embroidered mark', verts, faces, color)

def mix(a, b, t):
    return a + (b-a) * t

def ease(t, start, end):
    k = min(1, max(0, (t-start)/(end-start)))
    return k*k*(3-2*k)

def sample(t, keys):
    """Compact C1 pose curves. The angle channels are unwrapped radians."""
    for j in range(1, len(keys)):
        a, b = keys[j-1], keys[j]
        if t <= b[0]:
            k = (t-a[0])/(b[0]-a[0])
            p, q = keys[max(0,j-2)], keys[min(len(keys)-1,j+1)]
            return [mix(x, y, k*k*(3-2*k)) + .5*k*(1-k)*((1-k)*(y-u)-k*(v-x))
                    for u, x, y, v in zip(p[1:], a[1:], b[1:], q[1:])]
    return keys[-1][1:]

def joint(start, end, pole, a, b):
    """Solve the hinge in the plane of the knee/elbow pole, not in screen space."""
    d = (end-start).length
    axis = (end-start).normalized()
    bend = (pole - axis*axis.dot(pole)).normalized()
    along = (d*d + a*a - b*b)/(2*d)
    return start + axis*along + bend*math.sqrt(max(.00025, a*a-along*along))

# Heel lead, loaded support, toe-off, heel recovery, high knee, reach.
# The foot moves backwards ~3.5 m per phase unit while on the turf.
RUN_FOOT = [
    (0, .283,.076,.035), (.09,-.032,.072,0), (.18,-.337,.112,-.265),
    (.27,-.506,.252,-.815), (.42,-.506,.525,-1.17), (.54,-.326,.58,-1.08),
    (.69,.066,.473,-.72), (.79,.315,.345,-.41), (.90,.442,.178,-.028),
    (1,.283,.076,.035)]
# Tilt, pelvis height, near-side ankle forward position, height and shoe pitch.
DIVE = [
    (0,.28,.81,.03,.075,0), (.11,.55,.68,-.10,.085,-.04),
    (.24,.96,.695,-.467,.155,-.46), (.39,1.32,.494,-.768,.34,-1.025),
    (.54,1.55,.181,-.798,.351,-1.39), (.64,1.515,.156,-.797,.241,-1.27),
    (.72,1.34,.216,-.66,.213,-1.12), (.83,.92,.422,-.456,.168,-.65),
    (.93,.49,.646,-.162,.085,-.045), (1,.27,.81,.025,.075,0)]

def render(i, group, t, orientation=0):
    for obj in list(hero.objects):
        bpy.data.objects.remove(obj,do_unlink=True)
    runner = group in ('dash','lead')
    run = group in ('run','dash')
    scoop = group == 'scoop'
    receive = group == 'stretch'
    throwing = group == 'throw'
    if DIAMOND: # Reserve the shirt number for the actual fielder or hitter in this play.
        from bpy_extras.object_utils import world_to_camera_view
    jump = group == 'jump'
    dive = group == 'dive'
    caught = group == 'secure'
    poster = group == 'ready'
    loading = group == 'load'
    beat = 2*pi*t
    # A wide split step before launch; knees absorb the landing, then the
    # glove moves. Head tracks the high ball independently from the rib cage.
    reach = ease(t, .08, .98) if group == 'set' else 0
    settle = ease(t, .05, .97) if caught else 0
    load = sin(pi*t) if loading else 0
    body_z = .81 - .094*load + .086*reach
    tilt = .27 + .14*load - .30*reach
    twist = -.18 + .16*reach
    roll = -.05 - .04*reach
    gaze = .38 + .15*reach
    turn = -.18 + .16*reach
    hip_twist = 0
    shift = -.032*load
    if poster:
        body_z, tilt, twist, roll, gaze, turn = .794,.26,-.24,-.105,.45,-.69
    if run:
        body_z = .906 - .052*cos(2*(beat-.70))
        tilt = .312 + .039*cos(2*(beat-.2))
        twist = -.246*cos(beat+.2)
        hip_twist = .151*cos(beat)
        roll, shift = .075*sin(beat-.32), .034*cos(beat-.66)
        gaze = .257 + .025*cos(2*beat-.5)
        turn = max(-.92,min(.92,-orientation*.37)) - twist*.81
    if DIAMOND:
        gaze = tilt-.04
        turn = -twist
        if group=='lead':
            body_z, tilt, gaze, turn = .76,.57,.5,-.35
        if group=='set':
            gaze,turn=.42+.08*reach,-.06
        if scoop:
            sink = ease(t,0,.96)
            body_z, tilt, twist, gaze, turn = .79-.232*sink,.36+.7*sink,-.08,.18+.12*sink,.1
            roll = -.07*sink
        if receive:
            stretch=ease(t,0,1)
            body_z,tilt,twist,turn=.838-.157*stretch,.27+.13*stretch,-.23,.22
            gaze,roll=tilt+.02,-.1*stretch
        if throwing:
            # Gather, put the stride foot down, rotate the hips and then release.
            body_z,tilt,twist,hip_twist,turn,gaze=sample(t,[
                (0,.679,.62,-.05,-.1,.1,.20),
                (.32,.853,.24,-.84,-.69,.78,.23),
                (.54,.81,.08,-.94,-.38,.91,.11),
                (.77,.798,.31,.12,.21,-.15,.27),
                (1,.783,.62,.76,.47,-.71,.54)])
            roll=-.19*sin(pi*t)
    if jump:
        body_z, tilt, reach, roll = sample(t, [
            (0,.756,.32,.19,-.05), (.13,.886,.112,.68,-.11),
            (.38,.951,-.08,1,-.164), (.57,.94,-.052,1,-.173),
            (.79,.866,.038,.86,-.09), (.94,.719,.35,.34,-.05),
            (1,.764,.304,.16,-.041)])
        twist, turn, gaze = -.204*(1-reach), -.11,.45
    if dive:
        tilt, body_z, dive_y, dive_z, dive_pitch = sample(t,DIVE)
        extend = ease(t,.05,.39)*(1-ease(t,.65,.965))
        twist, roll, turn = .12*extend, -.055*extend, -.2
        gaze = .36 + .62*extend
    if caught:
        reach = 1 - settle
        body_z = .896 - .12*sin(t*pi) - .023*settle
        tilt = -.03 + .263*sin(pi*t) + .13*settle
        twist = -.02 + .33*settle
        roll = -.09 + .128*settle
        gaze, turn = .53 - .64*settle, -.02 - .335*settle

    def rotate(angle, axis):
        return Matrix.Rotation(angle, 3, axis)
    yaw = rotate(orientation, 'Z')
    pelvis = V((shift,0,body_z))
    rib = rotate(-tilt,'X') @ rotate(roll,'Y') @ rotate(twist,'Z')
    hips = rotate(hip_twist,'Z')
    def T(p):
        return yaw @ V(p)
    def trunk(p):
        return pelvis + rib @ (V(p)-V((0,0,.93)))
    def torso(p):
        return T(trunk(p))
    def belt(p):
        return T(pelvis + hips @ V(p))

    # Joined pelvis, folded blousing above the waistband, raglan shoulders.
    loft('Seat',[(0,0,-.116,.108,.079),(0,-.008,-.074,.171,.122),
        (0,-.013,-.012,.177,.127),(0,0,.044,.157,.118)],pants,belt,24)
    shirt_rings=[
        (0,0,.915,.154,.109),(0,0,.968,.159,.119),(0,0,.992,.176,.128),
        (0,0,1.019,.168,.117),(0,.002,1.035,.172,.121),(0,0,1.073,.162,.114),
        (0,.005,1.12,.167,.113),(0,.008,1.175,.183,.123),(0,.005,1.275,.208,.128),
        (0,.004,1.368,.225,.116),(0,-.001,1.422,.215,.103),
        (0,-.001,1.468,.169,.083),(0,-.003,1.51,.083,.063)]
    loft('Jersey',shirt_rings,jersey,torso,28)
    loft('Collar',[(0,-.001,1.49,.104,.079),(0,-.001,1.512,.092,.068),(0,-.005,1.522,.071,.059)],ink,torso)
    loft('Belt',[(0,0,.005,.17,.126),(0,0,.048,.168,.125)],navy,belt,28)
    for a in [0, .75, -.75, 1.8, -1.8]:
        x,y=.168*sin(a),-.125*cos(a)
        tube('Belt loop',[(V((x,y,z)),.012,.006) for z in (0,.056)],pants,belt,8)
    oval('Buckle',(0,.127,.027),(.029,.009,.017),buckle if UNIFORM=='classic-pinstripe' else laces,belt)
    for z,y in [(1.043,.119),(1.153,.124),(1.245,.133),(1.355,.120),(1.45,.094)]:
        oval('Buttons',(0,y,z),(.004,.003,.004),white,torso)
    if DIAMOND:
        # Store an affine transform of the back panel in cropped atlas pixels.
        bpy.context.view_layer.update()
        def panel(x,z):
            point=world_to_camera_view(scene,cam,torso((x,-.13,z)))
            return V((TILE*point.x-16,TILE*(1-point.y)-8))
        centre=panel(0,1.25)
        u=panel(.24,1.25)-centre
        v=panel(0,1.01)-centre
        glyph=[round(k,2) for k in (*u,*v,*centre)] if u.x*v.y-u.y*v.x>47 else None
        with open(f'{OUT}/{i:03}.json','w') as meta:
            json.dump(glyph,meta)
    else:
        text('8',torso,(0,-.13,1.237),.39,ink,-1)
    if UNIFORM=='classic-pinstripe':
        # +X is the fielder's right looking from behind; wearer-left is -X.
        crest(torso, -.097, 1.309, .0119, crest_ink, shirt_rings, .0047)
    elif UNIFORM=='maruta':
        text('A',torso,(-.095,.119,1.345),.13,ink,1)
        text('YAMADA',torso,(-.095,.125,1.268),.04,ink,1)
    elif UNIFORM=='komaru':
        text('KOSEI',torso,(0,.135,1.304),.115,ink,1)
    elif UNIFORM=='ichiko':
        text('KODAI',torso,(0,.135,1.327),.119,ink,1)
        text('ICHIKO',torso,(-.063,.131,1.259),.052,wine,1)
    elif UNIFORM=='seiai':
        text('聖',torso,(.092,.13,1.304),.133,ink,1)
        text('愛',torso,(-.092,.13,1.304),.133,ink,1)
    elif UNIFORM=='pinstripe':
        text('N',torso,(-.084,.122,1.304),.165,ink,1)
    else:
        text('NISHI',torso,(0,.135,1.304),.12,ink,1)
    # Collar-to-hair transition and a separate skull transform to hold gaze.
    head_basis = rib @ rotate(turn,'Z') @ rotate(gaze,'X')
    def head(p):
        return T(trunk((0,0,1.547)) + head_basis @ (V(p)-V((0,0,1.547))))
    loft('Neck',[(0,-.008,1.474,.069,.065),(0,-.001,1.581,.064,.063),(0,0,1.609,.066,.061)],skin,torso)
    loft('Face and jaw',[
        (0,.036,1.535,.032,.043),(0,.029,1.546,.054,.062),
        (0,.012,1.582,.076,.081),(0,.006,1.622,.086,.091),
        (0,.003,1.651,.086,.092),(0,.003,1.68,.088,.097),
        (0,-.009,1.72,.084,.089),(0,-.01,1.756,.055,.052),(0,-.009,1.776,.027,.032)],
        skin,head,24)
    loft('Hairline',[(0,-.049,1.592,.048,.043),(0,-.049,1.613,.076,.062),
        (0,-.031,1.649,.086,.081),(0,-.015,1.684,.092,.099),
        (0,-.014,1.72,.087,.093),(0,-.014,1.757,.062,.069)],hair,head,22)
    for side in [-1,1]:
        oval('Ear',(side*.085,.004,1.615),(.016,.016,.030),skin,head)
        oval('Concha',(side*.097,.005,1.616),(.004,.01,.018),lip,head)
        oval('Eye',(side*.033,.089,1.635),(.014,.006,.0045),eye,head)
        tube('Brow',[(V((side*x,y,z)),.004,.003) for x,y,z in
             [(.014,.096,1.648),(.039,.087,1.654),(.054,.077,1.65)]],hair,head,7)
    loft('Bridge',[(0,.093,1.598,.012,.012),(0,.097,1.607,.016,.02),
        (0,.09,1.65,.008,.009)],skin,head,12)
    oval('Mouth',(0,.093,1.575),(.022,.006,.004),lip,head)
    cap_rings=[(0,-.004,1.669,.094,.104),(0,0,1.687,.100,.106),
        (0,-.004,1.72,.101,.104),(0,-.008,1.759,.092,.095),(0,-.01,1.791,.067,.07),
        (0,-.01,1.81,.023,.024)]
    if runner:
        loft('Helmet',cap_rings,helmet,head,24)
        for side in (-1,1):
            oval('Ear guard',(side*.092,.0,1.64),(.019,.067,.083),helmet,head)
            oval('Vent',(side*.111,.003,1.624),(.003,.017,.019),hair,head)
    else:
        loft('Six panel cap',cap_rings,capM,head,24)
    oval('Button',(0,-.01,1.813),(.012,.012,.008),ink,head)
    if UNIFORM=='classic-pinstripe':
        crest(head, 0, 1.731, .0042, white, cap_rings, .0038)
    elif RIVAL:
        text(letter,head,(0,.106,1.733),.082,cap_thread,1)
    else:
        text('N',head,(0,.106,1.734),.082,white,1)
    for a in [0,1.04,-1.04,2.09,-2.09]:
        tube('Crown seam',[(V((sin(a)*r,-.008-cos(a)*r,z)),.002,.002) for r,z in
            [(.101,1.683),(.101,1.725),(.091,1.759),(.067,1.79),(.014,1.81)]],capSeam,head,6)
    P=[]
    for offset in (0,.009):
        for j in range(2):
            for k in range(13):
                v=(k-6)/6
                P.append(head((v*(.093+j*.01), .052+j*.132*(1-v*v*.78), 1.686-.03*v*v-.014*j+offset)))
    F=[]
    for k in range(12):
        for j in (0,26): F.append((j+k,j+k+1,j+k+14,j+k+13))
        F.append((13+k,14+k,40+k,39+k))
    mesh('Curved brim',P,F,helmet if RIVAL and runner else brim)
    for side in [-1,1]:
        phase = (t + (.5 if side < 0 else 0)) % 1
        hip = pelvis + hips @ V((side*.088,0,-.03))
        pitch, splay = 0, -.21*side
        ankle = V((side*(.232-.05*reach), -.055*side, .073))
        if poster:
            ankle = V((side*.294,-.127*side,.073))
        if run:
            foot_y, foot_z, pitch = sample(phase,RUN_FOOT)
            ankle = V((side*(.089+.022*sin(2*pi*phase)),foot_y,foot_z))
            splay = -.073*side
        if scoop:
            ankle=V((side*(.25+.095*sink),-.08*side,.073))
        if receive:
            ankle=V((side*.15,-side*(.119+.289*stretch),.073))
        if throwing:
            step=ease(t,.11,.52)
            ankle=V((side*(.217-.107*step),-.11*side-side*.246*step,.073))
            if side>0:
                follow=ease(t,.75,1)
                ankle.y+=follow*.299
                ankle.z+=follow*.201
                pitch=-follow*.82
        if jump:
            lift = sin(pi*t)**1.4
            ankle.y += lift*(-.224 if side < 0 else .126)
            ankle.z += lift*(.225 if side < 0 else .325)
            ankle.x *= 1-.47*lift
            pitch = -lift*(.96 if side<0 else .47)
        if dive:
            ankle.x = side*(.219-.109*extend)
            ankle.y = dive_y + side*(.065*extend + .167*sin(pi*t)*ease(t,.61,.72))
            ankle.z = dive_z + side*.083*extend
            pitch = dive_pitch
        knee = joint(hip, ankle, V((side*(.063 if run else .35),1,0)), .435,.434)
        if dive:
            knee.z = max(.074,knee.z)
        thigh = hip.lerp(knee,.48)
        upper_calf = knee.lerp(ankle,.36)
        cuff = knee.lerp(ankle,.39 if RIVAL else .61)
        tube('Twill',[(hip,.105,.112),(hip.lerp(knee,.23),.107,.103),(thigh,.094,.097),
            (hip.lerp(knee,.81),.077,.078),(knee,.071,.076),(knee.lerp(ankle,.084),.073,.071),
            (upper_calf,.072,.074),(knee.lerp(ankle,.38 if RIVAL else .51),.066,.067),(cuff,.059,.06)],pants,T,20)
        if UNIFORM!='classic-pinstripe' and not RIVAL:
            tube('Side piping',[(p+V((side*r,0,.0)),.006,.006) for p,r in
                [(hip,.104),(thigh,.093),(knee,.071),(upper_calf,.071),(cuff,.059)]],piping,T,8)
        tube('Stocking',[(upper_calf,.066,.063),(cuff,.057,.056),
            (cuff.lerp(ankle,.65),.042,.042),(ankle,.042,.044)],ink,T)
        if RIVAL:
            stripes = []
            if UNIFORM=='maruta':
                stripes=[(.3,.54,wine),(.34,.37,white),(.42,.45,white),(.50,.53,accent),(.66,1,white)]
            elif UNIFORM=='komaru':
                stripes=[(.72,1,wine)]
            elif UNIFORM=='ichiko':
                stripes=[(.48,.56,white),(.63,.71,cap_thread),(.71,.79,green),(.79,1,white)]
            for a,b,thread in stripes:
                def band(u):
                    r=max(.043,.058-.023*u)
                    return (cuff.lerp(ankle,u),r,r+.0006)
                tube('Sock band',[band(a),band(b)],thread,T)
        # Local foot roll keeps heel, toe box, laces and sole together.
        foot_basis = rotate(splay,'Z') @ rotate(pitch,'X')
        def foot(p):
            return T(ankle + foot_basis @ V(p))
        oval('Heel',(0,-.018,-.008),(.051,.062,.051),shoe,foot)
        oval('Cleat upper',(0,.048,-.017),(.054,.117,.05),shoe,foot)
        oval('Toe box',(0,.112,-.028),(.058,.079,.034),shoe,foot)
        oval('Outsole',(0,.056,-.055),(.059,.136,.015),sole,foot)
        oval('Heel flash',(0,-.071,-.012),(.031,.008,.012),white,foot)
        for j in range(3):
            tube('Laces',[(V((x,.036+.016*j,.027-.003*j)),.003,.003) for x in (-.025,.025)],white,foot,6)
        for j in (-.03,.09,.144):
            for x in [-.026,.026]:
                oval('Spike',(x,j,-.068),(.01,.013,.008),seam,foot)

    for side in [-1,1]:
        glove = side<0 and not runner
        shoulder = trunk((side*.191,.004,1.405))
        # Offsets are measured from the shoulder blade, not the hip. The
        # bare hand first balances the body, then covers the ball.
        balance = V((-.234,.202,-.42)) if glove else V((.14,.22,-.422))
        raised = V((-.076,.242,.441)) if glove else V((.013,.302,.143))
        if jump:
            raised = V((-.046,.166,.506)) if glove else V((.175,.22,.086))
        offset = balance.lerp(raised,reach)
        if poster:
            offset = V((-.288,.232,.285)) if glove else V((.221,.183,-.396))
        if caught:
            offset = raised.lerp(V((.067,.318,-.104) if glove else (-.104,.374,-.109)),settle)
        if dive:
            extension = V((-.052,.541,-.005)) if glove else V((.083,.276,-.065))
            offset = balance.lerp(extension,extend)
            # On the slide, plant the free palm and push the chest clear
            # before the feet come back underneath the body.
            if not glove:
                brace = ease(t,.39,.54)*(1-ease(t,.73,.92))
                offset = offset.lerp(V((.104,.045,max(-.48,.087-shoulder.z))),brace)
        if scoop:
            # Left glove down between the feet, right hand poised over the pocket.
            goal=V((-.045,.64,.225)) if glove else V((.051,.585,.341))
            offset = balance.lerp(goal-shoulder,sink)
        if receive:
            goal=V((-.064,.533,.056)) if glove else V((.204,-.202,-.319))
            offset = balance.lerp(goal,stretch)
        if throwing:
            keys = [(0,.1,.35,-.36),(.35,.073,.339,-.092),(.56,.044,.451,-.06),
                    (.77,.147,.20,-.215),(1,.131,.14,-.32)] if glove else [
                    (0,-.158,.344,-.295),(.32,-.097,.36,-.013),(.55,.385,-.172,.251),
                    (.69,.247,-.054,.462),(.8,.11,.423,.285),(1,-.208,.353,-.29)]
            offset=V(sample(t,keys))
        wrist = shoulder + offset
        pole = V((side*.94,-.51,-.57))
        if run:
            # A forearm lags the humerus; glove side has a smaller swing.
            arm_beat = beat + (.0 if side > 0 else pi)
            a = -.245 - (.737 if glove else .91)*cos(arm_beat+.23)
            b = a + 1.505 - .327*cos(arm_beat-.19)
            elbow = shoulder + V((side*.065,.292*sin(a),-.292*cos(a)))
            wrist = elbow + V((-side*.053,.244*sin(b),-.244*cos(b)))
        else:
            elbow = joint(shoulder,wrist,pole,.302,.265)
            if dive:
                wrist.z = max(.083,wrist.z)
                elbow.z = max(.082,elbow.z)
        oval('Shoulder',shoulder,(.097,.095,.093),sleeve,T)
        tube('Sleeve',[(shoulder,.099,.098),(shoulder.lerp(elbow,.33),.098,.088),
            (shoulder.lerp(elbow,.66),.082,.078),(shoulder.lerp(elbow,.78),.08,.077)],sleeve,T,18)
        bands = [(.744,.781,braid)] if UNIFORM=='classic-pinstripe' else [(.65,.68,ink),(.69,.716,braid),(.72,.79,ink)]
        if RIVAL: bands = [(.68,.72,ink),(.72,.741,wine)] if UNIFORM=='ichiko' else []
        for a,b,color in bands:
            tube('Sleeve bands',[(shoulder.lerp(elbow,u),.083,.079) for u in (a,b)],color,T,18)
        tube('Undershirt',[(shoulder.lerp(elbow,.65),.064,.063),
            (elbow,.059,.054),(elbow.lerp(wrist,.28),.057,.05),
            (elbow.lerp(wrist,.68),.045,.041)],ink,T,18)
        oval('Elbow',elbow,(.057,.056,.056),ink,T)
        tube('Wrist',[(elbow.lerp(wrist,.61),.044,.039),
            (elbow.lerp(wrist,.85),.034,.033),(wrist,.032,.034)],skin,T)
        # Orthonormal hand space. Palm and a separate thumb, curled fingertips,
        # reinforced glove heel, cross-laced web and rolled leather edges.
        n = (wrist-elbow).normalized()
        if dive and not glove:
            n = n.lerp(V((0,1,-.162)),.97*brace).normalized()
        if glove and not run:
            to = V((-.49,.15,.85))
            if dive:
                to = to.lerp(V((-.03,1,.085)),extend)
            n = n.lerp(to,.73*max(reach, extend if dive else 0, 1 if poster else 0)).normalized()
        if scoop and glove:
            n=n.lerp(V((-.08,.25,-.96)),sink).normalized()
        elif receive and glove:
            n=n.lerp(V((-.34,.47,.82)),stretch).normalized()
        elif not run and not dive and not jump and not poster and not caught and not throwing and glove:
            n = n.lerp(V((-.62,.16,-.73)),.82*(1-reach)).normalized()
        lateral = V((1,0,0))
        lateral = (lateral-n*lateral.dot(n)).normalized()
        palm = n.cross(lateral)
        def hand(p):
            u,v,d = p
            return T(wrist + lateral*u + n*v + palm*d)
        if glove:
            closed = .75*settle
            oval('Glove heel',(0,.056,0),(.096,.078,.049),leather,hand)
            oval('Pocket',(.011,.091,.035),(.083,.09,.026),pocket,hand)
            oval('Strap',(0,.02,-.024),(.076,.032,.022),leather,hand)
            oval('Shield',(0,.021,-.045),(.032,.016,.004),accent,hand)
            for ix in range(4):
                u=(ix-2)*.039
                length=.214+.017*(1-abs(ix-1.7)/2)
                distal=u*(1.39-.467*closed)
                tip=.03+closed*.08
                tube('Leather',[(V((u,.05,0)),.032,.033),(V((u*1.21,.127,.008)),.03,.027),
                    (V((distal,length-.023,tip)),.023,.023),(V((distal,length,tip+.011)),.013,.012)],leather,hand)
                tube('Lace',[(V((distal+v,length-.03+abs(v)*.42,tip-.023)),.004,.004)
                    for v in [-.028,0,.028]],laces,hand,7)
                tube('Binding',[(V((u-.017,.062,-.029)),.003,.003),
                    (V((distal-.014,length-.044,tip-.025)),.003,.003)],pocket,hand,6)
            tube('Thumb',[(V((.059,.042,.01)),.048,.04),(V((.104,.092,.02)),.039,.036),
                (V((.132-.046*closed,.152,.053)),.031,.027),
                (V((.121-.052*closed,.179,.063)),.015,.016)],leather,hand)
            for v in [.113,.154,.182]:
                tube('Laced web',[(V((.038,v,.013)),.012,.014),(V((.12-.043*closed,v-.014,.037)),.011,.012)],pocket,hand,8)
            if caught:
                oval('Ball',(.042,.123,.077),(.037,.037,.037),white,hand)
        else:
            oval('Palm',(0,.048,0),(.043,.067,.029),skin,hand)
            for ix in range(4):
                u=(ix-1.5)*.019
                length=.151-.009*abs(ix-1)
                tube('Finger',[(V((u,.075,.002)),.012,.012),(V((u,length-.022,.012)),.011,.01),
                    (V((u,length,.033)),.009,.009),(V((u,length-.009,.047)),.007,.008)],skin,hand,8)
            tube('Thumb',[(V((-.025,.025,.007)),.021,.017),(V((-.043,.067,.026)),.015,.015),
                (V((-.029,.097,.039)),.011,.011)],skin,hand,9)

    scene.render.filepath=f'{OUT}/{i:03}.png'
    bpy.ops.render.render(write_still=True)
    print(f'POSE {i} {group}',flush=True)
    for bank in (bpy.data.meshes,bpy.data.curves):
        for data in list(bank):
            if not data.users:bank.remove(data)

# Uniform rows, ordered identically in pack-catch-fielder.py and catch-art.ts.
poses = ([('load',k/7,0) for k in range(8)] +
         [('set',k/7,0) for k in range(8)] +
         [('run',k/16,(-j if j<=4 else 8-j)*pi/4) for j in range(8) for k in range(16)] +
         [('jump',k/15,0) for k in range(16)] +
         [('secure',k/7,0) for k in range(8)] +
         [('dive',k/15,yaw) for yaw in (-pi/2,pi/2) for k in range(16)])
if TILE > 256:
    poses = [('ready',0,-.555)]
if DIAMOND:
    # Use eight headings for infield coverage. Base paths need the diagonals only.
    directions=[(-j if j<=4 else 8-j)*pi/4 for j in range(8)]
    poses=([('wait',0,yaw) for yaw in directions] +
           [('run',k/12,yaw) for yaw in directions for k in range(12)] +
           [('dash',k/12,yaw) for yaw in directions[1::2] for k in range(12)] +
           [('lead',0,yaw) for yaw in directions[1::2]] +
           [('scoop',k/7,pi) for k in range(8)] +
           [('throw',k/7,yaw) for yaw in directions for k in range(8)] +
           [('stretch',k/3,yaw) for yaw in directions for k in range(4)] +
           [('set',k/7,pi) for k in range(8)])
selection=os.environ.get('CATCH_RENDER_POSES')
for i,(pose,t,yaw) in enumerate(poses):
    if selection and i not in [int(v) for v in selection.split(',')]:continue
    render(i,pose,t,yaw)
