"""Original plate crew. Reuse the outfielder's materials and mesh helpers.
Run blender --background --factory-startup --python scripts/render-plate-crew.py
then node scripts/pack-plate-crew.mjs. Set PLATE_RENDER_OUT for both steps.
Art space is in units of the 480 x 360 pitching camera. The arm and glove
remain independent so every possible release can meet the ball in real time.
"""
import math
import os
from pathlib import Path
import runpy
import tempfile

import bpy
from mathutils import Vector as V

out = Path(os.environ.get("PLATE_RENDER_OUT", Path(tempfile.gettempdir()) / "plate-crew"))
out.mkdir(exist_ok=True, parents=True)
os.environ.update(CATCH_RENDER_POSES="-1", CATCH_RENDER_OUT=str(out), CATCH_UNIFORM="classic")
base = runpy.run_path(str(Path(__file__).with_name("render-catch-fielder.py")))
scene, cam, hero = (base[k] for k in ("scene", "cam", "hero"))
mat, tube, loft, oval = (base[k] for k in ("mat", "tube", "loft", "oval"))
skin, hair, white, lip, shoe, sole = (base[k] for k in ("skin", "hair", "white", "lip", "shoe", "sole"))
gold, cotton, pants = (base[k] for k in ("accent", "jersey", "pants"))
dark = mat("Under pad", (.005, .010, .018), .72)
navy = mat("Guard edges", (.009, .019, .045), .42, .004)
plate = mat("Indigo impact panels", (.025, .052, .113), .33, .002)
trim = mat("Guard seams", (.105, .155, .212), .53, .005)
black = mat("Cap and trousers", (.022, .032, .048), .82, .005)
blue = mat("Blue-grey umpire polo", (.089, .154, .211), .76, .004)
chrome = mat("Brushed alloy", (.41, .51, .61), .23)
chrome.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = .74
leather = mat("Oil-tanned saddle leather", (.277, .083, .019), .58, .005)
russet = mat("Dark welting", (.11, .026, .009), .63, .006)
pocket = mat("Burnished pocket", (.061, .021, .010), .53, .003)
thread = mat("Rawhide", (.55, .292, .116), .61, .004)
stealth = mat("Faceguard coating", (.064, .089, .117), .25)
scene.world.color = (.155, .191, .225)
scene.render.threads = int(os.environ.get("PLATE_THREADS", "5"))
scene.cycles.samples = int(os.environ.get("PLATE_SAMPLES", "36"))
scene.cycles.max_bounces = 3
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = .042
scene.view_settings.exposure = -.14
for lamp, (power, tint) in zip([o for o in scene.objects if o.type == "LIGHT"], [
        (685, (1, .85, .68)), (500, (.51, .69, 1)), (1850, (.87, .94, 1))]):
    lamp.data.energy = power
    lamp.data.color = tint

def identity(p):
    return V(p)

def point(x, y, d=0):
    return V((x / 120, d / 120, (270 - y) / 120))

def ellipsoid(name, color, origin, radii, tilt=0):
    x, y, d = origin
    sx, sy, sd = radii
    a, b = math.cos(tilt), math.sin(tilt)
    def orient(p):
        return point(x + a*p.x - b*p.z, y - b*p.x - a*p.z, d + p.y)
    return oval(name, (0,0,0), (sx,sd,sy), color, orient)

def shell(name, color, rings):
    data = [(x/120,d/120,(270-y)/120,sx/120,sd/120) for x,y,d,sx,sd in rings]
    return loft(name, data, color, identity, 28)

def band(name, color, parts):
    return tube(name, [(point(x,y,d),rx/120,ry/120) for x,y,d,rx,ry in parts],
                color, identity, 14)

def seam(name, color, r, *points):
    return tube(name, [(point(*p),r/120,r/120) for p in points], color, identity, 9)

def mask(cx,cy,catcher,look=0):
    """Cushions, separate chin guard, convex bars and padded helmet crown."""
    color = navy if catcher else black
    shell("Chin and temples", skin, [
        (cx,cy+13,-10,4.3,6.9),(cx,cy+11,-10,7,8.4),
        (cx,cy+6,-9,9,10.5),(cx,cy,-9,10,11.3),
        (cx,cy-7,-8,10.5,11.8),(cx,cy-12,-7,8.2,10)])
    shell("Helmet shell", color, [
        (cx,cy-6,-7,12.7,14.5),(cx,cy-10,-7,12.5,14.2),
        (cx,cy-13,-7,11,13),(cx,cy-16.5,-7,7,8),(cx,cy-17.6,-7,2,4)])
    ellipsoid("Recessed crown", plate if catcher else black, (cx,cy-11.9,-11),(8.8,5.6,9))
    ellipsoid("Brow pad", dark,(cx,cy-6.4,-19),(10.6,2.1,3.2))
    if not catcher:
        ellipsoid("Plate umpire peak", black,(cx,cy-7.6,-20),(11,1,6.3))
    ellipsoid("Nose", skin,(cx+look*.55,cy+2,-20),(1.52,3,2.46))
    ellipsoid("Mouth", lip,(cx+look*.4,cy+7,-19.5),(2.2,.53,1.1))
    ellipsoid("Chin padding",dark,(cx,cy+12,-18.5),(8,3.4,4))
    for s in (-1,1):
        def q(x,y,d):
            return (cx+s*x,cy+y,d)
        ellipsoid("Cheek block", color,q(9.7,3,-15),(3,7.4,4),s*.18)
        ellipsoid("Ear guard",plate if catcher else dark,q(11.4,.4,-6),(2.5,6.2,6.6))
        ellipsoid("Ear hole",dark,q(12.55,.4,-11),(1.65,2,1.7))
        ellipsoid("Eye",white,q(4.1,-1.7,-19.6),(2.08,.71,.79))
        ellipsoid("Eye focus",hair,(cx+s*4+look,cy-1.59,-20.4),(.84,.85,.67))
        seam("Brow",hair,.68,q(1.6,-3.2,-20.6),q(4.2,-4.1,-20.5),q(7,-4,-19.2))
        seam("Eyelid",hair,.34,q(1.7,-1.5,-20.2),q(4,-2.5,-20.4),q(6.5,-2.1,-19.5))
        seam("Side cage",chrome if catcher else stealth,.68,q(11,-8,-14),q(13,-3,-17),q(12,6,-18),
             q(9,12,-19),q(6,15,-22),q(0,16,-23))
        seam("Upright",stealth,.86,q(7,-8,-23),q(8,-3,-22.5),q(6,4,-23.5),q(3.4,14,-24))
        seam("Rib",chrome if catcher else black,.58,q(6,2,-23.5),q(4,10,-25),q(3.5,15.5,-24.3))
        for h in (-14,-11):
            seam("Vent",dark,.58,q(4,h,-19.6),q(7,h+1,-17.9))
        for h in (-6,6):
            ellipsoid("Rivet",chrome,q(12.1,h,-16),(.98,.98,.91))
    for h,depth in [(-7,-23.8),(1,-25),(6,-25.5),(11.5,-25)]:
        seam("Mask bar",(chrome if h in (-7,6) else stealth) if catcher else black,.74,
             (cx-12.8,cy+h-.3,-16),(cx-8,cy+h-.3,-22),
             (cx,cy+h+.7,depth),(cx+8,cy+h-.3,-22),(cx+12.8,cy+h-.3,-16))
    if catcher:
        shell("Throat bib",navy,[(cx,cy+23,-19,4,2),(cx,cy+20,-19,6.5,2),(cx,cy+15,-19,7,2)])
        seam("Braid",gold,.43,(cx-4,cy+19,-21),(cx,cy+20.5,-21),(cx+4,cy+19,-21))

def cleat(x,y,s):
    for name,color,dy,h,length,offset in [
            ("Rubber",sole,-1.5,2,14.5,6), ("Upper",shoe,-5.4,5.5,13.7,5.2),
            ("Ankle",navy,-9,7,8,0)]:
        ellipsoid(name,color,(x+s*offset,y+dy,-4),(length,h,12),-.07*s)
    for k in (-6,0,6,12):
        ellipsoid("Spike",dark,(x+s*k,y,-8),(.84,1.6,2.8))
    seam("Heel",trim,.78,(x-7*s,y-5,-12),(x+4*s,y-3,-16),(x+11*s,y-3,-13))
    for k in range(3):
        seam("Lace",white,.41,(x+2*s*k,y-10+k,-14),(x+5*s+s*2*k,y-9+k,-13))

def umpire(t):
    """An umpire in the slot, right arm rises only for called strikes."""
    for s in (-1,1):
        knee= -7+s*39
        foot= -7+s*48
        band("Trouser leg",black,[
            (-7+s*11,179,12,15,19),(knee,193,-2,14,12),(knee,203,-2,12,12),
            (foot,236,0,10.9,10),(foot,250,0,11,11)])
        cleat(foot,256,s)
    shell("Polo",blue,[
        (-8,189,4,26,18),(-8,176,1,28,18),(-11,150,1,26,18),
        (-13,132,0,34,21),(-14,118-5*t,0,34,17),
        (-15,107-5*t,0,24,15),(-16,105-4*t,0,13,12)])
    shell("Belt",dark,[(-8,189,2,27,19),(-8,184,2,27,19)])
    for s in (-1,1):
        seam("Collar",black,2,(-17+s*13,108-5*t,-14),(-17+s*17,119-4*t,-18),
             (-17+s*9,116-4*t,-21),(-17,124-4*t,-22))
        seam("Piping",white,.51,(-17+s*13,108-5*t,-16),(-17+s*17,119-4*t,-20),
             (-17+s*9,116-4*t,-23),(-17,124-4*t,-24))
    seam("Placket",dark,.8,(-16,121,-22),(-14,139,-22))
    for k in range(2):
        ellipsoid("Button",white,(-16+k,126+8*k,-23),(.9,.9,.9))
    band("Left sleeve",blue,[(12,122,2,12,13),(23,134,1,12,12),(30,154,2,9,9)])
    band("Left arm",skin,[(30,152,0,7,7),(32,165,-4,7,7),(29,185,-10,4,4)])
    ex,ey=-59-9*t,150-18*t
    hx,hy=-54-10*t,177-83*t
    band("Right sleeve",blue,[(-36,121-4*t,2,13,14),(-44,126-5*t,2,13,13),
                             (-53-5*t,136-12*t,-1,12,11),(ex+2,ey-2,-4,9,8)])
    ellipsoid("Shoulder seam",blue,(-39,121-5*t,0),(12,13,13),-.22)
    for k,color in [(0,navy),(2,white)]:
        seam("Cuff",color,1.25 if k==0 else .52,
             (ex-5,ey-9-k,-5),(ex+1,ey-6-k,-13),(ex+10,ey-1-k,-8))
    ellipsoid("Elbow",skin,(ex,ey,-5),(7.3,7.9,7))
    band("Forearm",skin,[(ex,ey,-4,7,7),(.7*ex+.3*hx,.7*ey+.3*hy,-12,7.6,7.6),
                         (hx,hy,-25,4.6,5)])
    ellipsoid("Hand",skin,(hx,hy,-26),(6,7.4,6.8))
    for i in range(4):
        ellipsoid("Fingers",skin,(hx+(i-1.5)*2.25,hy-.9,-31.2),(1.6,4.9,2.4),-.1)
    ellipsoid("Thumb",skin,(hx+3.6,hy+1.5,-33),(2,4.4,2.7),-.77)
    ellipsoid("Left hand",skin,(28,186,-11),(5,8,5.8))
    band("Pocket",blue,[(-38,139,-14,6,3),(-37,145,-15,6,3),(-36,149,-14,3,3)])
    seam("Patch",navy,1.1,(-42,138,-18),(-32,138,-18),(-32,145,-19),(-36,149,-18),(-42,145,-17),(-42,138,-18))
    seam("Patch braid",gold,.67,(-40,141,-19),(-37,145,-20),(-34,141,-20))
    mask(-23+2*t,99-10*t,False,.34)

def catcher(l):
    cx=11*l
    shell("Seat",pants,[(0,226,10,19,15),(0,217,11,31,22),(cx*.3,199,10,24,19)])
    for s in (-1,1):
        k,f=45*s,41*s
        band("Crouching thigh",pants,[(16*s,211,10,16,16),(31*s,203,1,16,17),
             (k,194,-8,13,14),(k,193,-11,10,12)])
        seam("Side stripe",navy,1.1,(s*22,213,-9),(s*31,207,-15),(s*42,202,-21))
        band("Lower leg",navy,[(k,195,1,10,11),(s*45,213,2,9,13),
             (s*43,224,1,10,10),(f,254,-1,7.4,7.5)])
        for y in (216,240):
            ellipsoid("Strap",dark,(s*44,y,-1),(11.2,3.2,12))
            ellipsoid("Buckle",trim,(s*53,y,-1),(2.3,3.1,5.4))
        cleat(f,266,s)
        ellipsoid("Knee foam",dark,(k,199,-12),(12.5,15.4,9.4))
        ellipsoid("Kneecap",plate,(k,197,-18),(11.3,11.8,6.7))
        seam("Wing",gold,.83,(k-7,198,-23),(k,201,-25.3),(k+7,198,-23))
        for j in range(2):
            ellipsoid("Knee flap",navy,(k,207+5*j,-14),(11-j,4.7,5.3))
            seam("Articulation",trim,.55,(k-8,207+5*j,-17),(k,210+5*j,-19),(k+8,207+5*j,-17))
        band("Shin guard",plate,[(k,213,-12,10,4.5),(s*45,221,-11,10,5),
                                  (f,248,-10,6.4,4.3),(f,254,-9,6,4)])
        for side in (-1,1):
            seam("Fluted shin",navy,1.35,(k+5*side,214,-16),(s*43+4*side,234,-16),(f+3*side,252,-14))
            seam("Gloss edge",trim,.4,(k+5*side,215,-17),(s*43+4*side,234,-17),(f+3*side,250,-15))
        ellipsoid("Instep",navy,(f+2*s,254,-11),(10,5.6,6))
    shell("Catcher jersey", cotton, [
        (cx*.5,211,2,23,16),(cx*.63,194,1,25,18),(cx*.77,177,0,29,20),
        (cx,158,0,33,18),(cx,147,0,28,15),(cx,143,0,18,10)])
    for s in (-1,1):
        ellipsoid("Sleeve",cotton,(cx+s*28,158,1),(12,14,11),s*.38)
        ellipsoid("Shoulder plate",plate,(cx+s*24,153,-10),(12,10.5,8),-s*.24)
        seam("Shoulder piping",trim,1,(cx+s*13,151,-17),(cx+24*s,148,-18),(cx+34*s,155,-15))
    band("Throwing arm",navy,[(cx-30,159,-1,10,10),(cx-38,180,-2,8,9),
                              (cx-34,195,-2,7,7),(cx-24,208,0,5,7)])
    shell("Protector", navy, [
        (cx*.46,222,-14,6,4),(cx*.55,217,-14,18,6),(cx*.64,201,-15,24,6),
        (cx*.79,180,-14,27,9),(cx,157,-12,25,9),(cx,148,-12,20,7)])
    for j in range(7):
        y=159+8.6*j
        width=(22,24,25,24,23,21,16)[j]
        z=(-20,-22,-22,-22,-21,-20,-20)[j]
        center=cx*(1-.069*j)
        for s in (-1,1):
            band("Rib pad",plate,[
                (center+s*1.5,y+4,z,3.7,3.2),(center+width*.47*s,y+3,z+1,4.1,3.8),
                (center+width*.87*s,y,z+5,4.2,3.5),(center+width*s,y+1,z+8,3.1,3.2)])
            seam("Bound edge",trim,.38,(center+s*1.2,y+6,z-3),
                 (center+s*width*.5,y+5,z-2.4),(center+s*width*.87,y+2,z+2))
            if j in (0,2,4,6):
                ellipsoid("Stud",chrome,(center+s*width*.91,y,z+1.7),(.81,.81,.81))
    seam("Chest insignia",gold,1.1,(cx-4,172,-26),(cx,174,-26),(cx+4,172,-26))
    mask(cx*1.1,132.5+abs(l)*1.8,True,l*.55)

def mitt(close):
    """The thumb rolls over the pocket while the padded rim cups the ball."""
    def at(a, radial=1):
        # radius variation and a break in the heel under the lacing
        angle=math.radians(a)
        v=math.sin(angle)
        w=math.cos(angle)
        thumb=max(0,-v)
        shut=close*(.79+.21*w)
        depth=-3-9*shut*abs(v)-2.6*thumb
        x=(14.7*radial*v*(1+.20*w-.39*shut))+2*w+1.1*close
        y=-16.6*radial*w+2.1*thumb+1.9*max(0,-w)*math.cos(3*angle)
        return (x,y,depth)
    width=1-.32*close
    ellipsoid("Backing",leather,(0,0,2.1),(15.3*width,17,5.8),-.19)
    ellipsoid("Palm",russet,(.8,1.3,-1.6),(12.7*width,12.9,3.6),-.2)
    ellipsoid("Recess",pocket,(1.1,-.3,-1.7),(10.6*width,11.6,3.9),-.23)
    for a,b in [(-158,-48),(-34,118),(116,166)]:
        band("Crescent",leather,[(*at(a+(b-a)*j/20),4.6-j*.03,5.3) for j in range(21)])
        for radius in (.75,1.24):
            seam("Rolled edge",russet,.78,*[(x,y,d-3) for x,y,d in
                [at(a+(b-a)*j/20,radius) for j in range(21)]])
    for a in range(-144,162,13):
        if -48<a<-22:
            continue
        x,y,d=at(a,.87)
        u,v,f=at(a+6,1.23)
        seam("Rawhide",thread,.55,(x,y,d-5.2),((x+u)*.5,(y+v)*.5,d-5.9),(u,v,f-4.1))
    for a in [64,91,119,147]:
        x,y,d=at(a,.88)
        seam("Palm seam",russet,.69,(x,y,d-4),(x*.81,y*.77,-6.6),(x*.57,y*.7,-5.8))
    for i in range(4):
        y=-17+i*2.9
        z=-9.5-close*4
        seam("Web",russet,1.67,(-14*width,y+9,z),(-9*width,y+3,z),(-2*width,y,z))
        seam("Cross lace",thread,.47,(-14*width,y+8,z-2),(-10*width,y+2.5,z-2),(-2*width,y,z-2))
    for i in range(2):
        seam("Spine",leather,1.15,((-15+7*i)*width,-7,-12-close*4),((-5+7*i)*width,-19,-10-close*4))
    band("Heel left",leather,[(-13*width,9,-6,4.8,4.3),(-8*width,14,-6,4,5),(-3*width,16,-7,3,4)])
    band("Heel right",leather,[(9*width,12,-5,5,5),(6*width,16,-4,4,5),(3*width,16,-6,2,4)])
    for i in range(3):
        seam("Heel knot",thread,.61,(-6*width,13+i*1.7,-12),(5*width,14+i*1.7,-10))

def render(name, cx,cy,w,h,fixed_scale=None):
    scale=fixed_scale or int(os.environ.get("PLATE_SCALE","3"))
    scene.render.resolution_x,scene.render.resolution_y=w*scale,h*scale
    cam.data.ortho_scale = max(w,h)/120
    cam.location=point(cx,cy,-1100)
    base["aimed"](cam,point(cx,cy,0))
    scene.render.filepath=str(out/(name+".png"))
    bpy.ops.render.render(write_still=True)
    print("PLATE",name,flush=True)
    for obj in list(hero.objects):
        bpy.data.objects.remove(obj,do_unlink=True)
    for bank in (bpy.data.meshes,bpy.data.curves):
        for data in list(bank):
            if not data.users:
                bank.remove(data)

selection=os.environ.get("PLATE_ONLY","").split(",")
for index in range(5):
    for label,model in (("catcher",catcher),("umpire",umpire),("mitt",mitt)):
        name=label+str(index)
        if selection!=[""] and name not in selection:
            continue
        model((index-2)/2 if label=="catcher" else index/4)
        if label=="mitt":
            render(name,0,0,48,48)
        elif label=="catcher":
            render(name,0,190,144,164)
        else:
            render(name,0,160,160,208)

# Additional close-up equipment for the same batter and pitcher skeletons.
# Local dimensions are centimetres. The attachment point of each tile is (0,0).
def along_foot(name,color,rings):
    # Preserve the sole thickness in screen space, even when the tangent is
    # almost parallel to X. The local cross-section spans vertical and depth.
    data=[(y,d,x,sy,sd) for x,y,d,sy,sd in rings]
    return loft(name,data,color,lambda p:point(p[2],p[0],p[1]),24)

def helmet(red):
    paint=(.29,.018,.011) if red else (.006,.018,.046)
    enamel=mat("Polished helmet",paint,.205,.0006)
    coat=enamel.node_tree.nodes["Principled BSDF"].inputs
    coat["Coat Weight"].default_value=.62
    coat["Coat Roughness"].default_value=.16
    crown=[
        (-1,-4.45,0,13.7,11.9),(-1,-7.5,0,13.22,11.6),(-1.4,-10.9,0,11.9,11),
        (-1.5,-13.4,0,9.75,9.45),(-1.55,-15.6,0,6.35,6.7),(-1.5,-16.5,0,3.7,3.75),
        (-1.58,-16.85,0,.85,.9)]
    shell("Shell",enamel,crown)
    band("Nape",enamel,[(-12,-5.5,-2.5,2.7,5.4),(-10,-2,-4,4.2,6),(-6,0,-5,4.5,5.6),
                         (-2,2,-5,3.4,5)])
    # Shield and brow. The rear flange wraps over the ear pad.
    ellipsoid("Ear pad",dark,(-1.2,1.6,-8.7),(5.65,8.5,2.86),.08)
    band("Ear guard",enamel,[(-2,-7,-7.1,6.6,5),(-2,-3,-7.5,6.4,4.86),
             (-2,1,-8,5.5,4.1),(-1,6,-8.2,4.3,3.18),(-.5,8.4,-8,2.73,2.3),(-.38,9,-8,1.5,1.21)])
    ellipsoid("Ear ring",trim,(-.85,2.8,-12),(2.5,2.96,.83),.02)
    ellipsoid("Ear hole",dark,(-.8,3,-12.6),(1.92,2.37,.82),.02)
    seam("Binding",dark,.72,(-12.6,-.8,-5),(-7.7,2.7,-7),(-5.6,6.6,-8.5),
         (-2.51,9,-8.3),(-1,9.5,-8.26),(1,9.2,-8),(2.5,7.35,-9))
    # Wide visor, tapered tip and a black underside.
    for col,dy in ((dark,.45),(enamel,-.18)):
        along_foot("Bill",col,[(6,-5.6+dy,0,1.23,10.4),(10,-5.52+dy,0,1.15,11.2),
             (14,-5.2+dy,0,1,10.1),(17,-4.4+dy,0,.78,7.7),(18.4,-3.56+dy,0,.49,4.3)])
    for j in range(3):
        h=-8+j*2.25
        ellipsoid("Side vent",dark,(-8.1+j*.4,h,-10.43-.32*j),(1.92,.62,.62),.05)
        seam("Vent lip",trim,.17,(-9.45+j*.4,h+.56,-10.6-.32*j),(-7.1+j*.4,h+.6,-10.9-.32*j))
    for side in (-1,1):
        seam("Moulded ridge",enamel,.43,(-12.1,-9.1,side*5),(-8,-13.56,side*5.6),
             (-2,-15.9,side*5),(5,-13.53,side*5.1),(9,-10,side*6))
        ellipsoid("Rivet",chrome,(2,5.4,side*10.95),(.57,.57,.56))

def pitcher_glove(shut):
    honey=mat("Sand kip",(.315,.113,.027),.58,.008)
    ellipsoid("Heel",honey,(0,3,2),(11,8,4.3))
    ellipsoid("Wrist",russet,(1,8,1),(7,3.5,3))
    ellipsoid("Grip pocket",pocket,(.32,-.77,.3),(9,8.6,3.3))
    for index,x in enumerate((-4.75,-.36,4.08,8.38)):
        top=-15.65+abs(index-1)*1.14
        u=x*(1.18-.34*shut)
        tip=-2-5*shut
        band("Fingertip",honey,[(x*.56,6,0,3.4,3.9),(x*.96,-2,1,2.97,3.72),
             (u,-8,tip*.45,2.74,3.1),(u,top+1,tip,2.42,2.31),(u,top,tip-.25,1.47,1.86)])
        seam("Binding",russet,.46,(x*.8,3,-3.5),(x-1,-4,-3),(u-1.6,top+1,tip-1.65))
        seam("Knuckle",thread,.31,(x*.9,2,-3.6),(x+.5,-3,-3),(u-.6,top+2,tip-2.43))
        for k in range(2):
            seam("Rawhide",thread,.45,(u-2,top+3+k*2,tip-1.5),(u,top+2+k*2,tip-2.53),
                 (u+2,top+2.6+k*2,tip-1.56))
    dx=3*shut
    band("Thumb",leather,[(-4,8,-1,4,4),(-9,2,-2,3.6,3.5),(-12+dx,-6,-4-shut*4,3.28,3.6),
                          (-12+dx,-10,-5-shut*4,1.66,1.9)])
    for i in range(4):
        y=-10+3*i
        d=-5.2-3*shut
        seam("H web",russet,1.54,(-13+dx,y+2,d),(-5+dx*.3,y,d+.6))
        seam("H web stitch",thread,.46,(-13+dx,y+.9,d-1.3),(-5+dx*.3,y-1,d-.5))
    seam("Thumb welting",thread,.68,(-11+dx,-8,-8-shut*4),(-9,2,-6),(-6,6,-4.8),(-1,8,-4))
    for i in range(6):
        u=-5+i*2
        seam("Heel knot",thread,.41,(u,6,-4),(u+1,9,-2.63))

def spike():
    # Ankle origin, toe toward the pitcher. Broad moulded heel and TPU sole.
    rubber=mat("TPU",(.015,.021,.038),.56)
    upper=mat("Mesh panels",(.019,.03,.062),.49,.003)
    for k in (-5,-2,3,10,15):
        ellipsoid("Stud",rubber,(k,2.54,-3),(.82,1.34,1.17))
    for i in range(2):
        y=2-i*.92
        along_foot("Sole",rubber if i==0 else trim,[(-7,y-.58,0,.83,3.9),(-3,y,0,1.1,5.5),
             (4,y-.45,0,.83,4.1),(12,y-.5,0,.93,5.5),(17.66,y-1,0,.87,3.9),(18.65,y-1.5,0,.53,2.8)])
    shell("Quarter panel",upper,[(1,1.06,0,8.9,6),(-.14,-5.7,0,7.62,5.9),
                                 (-.68,-8.2,0,6.99,5.45),(-.73,-9.05,0,5.79,5.3)])
    along_foot("Vamp",shoe,[(1,-4,0,5.2,5.5),(8,-2.3,0,3.85,5.41),(13,-1.92,0,3.3,5.17),
                      (17,-1.74,0,2.23,3.72),(18.4,-1.06,0,1,2.57)])
    for j in range(4):
        x=3+j*1.83
        seam("Flat laces",trim,.5,(x-1,-8.8+j*.91,-3.6),(x+2,-7.52+j*.88,-4.22))
        seam("Lacing",white,.36,(x,-8.1+j*.85,-4.1),(x+2,-8.24+j*.86,-3.3))
    seam("Stitch",trim,.61,(-5.89,-7.37,-3.7),(-4.5,-2.7,-5.6),(1,-.9,-6.31),
         (7,-2.8,-5.58),(10,-1.96,-5.7))
    seam("Heel tab",white,.43,(-3.4,-6.1,-5.63),(-1,-3.62,-6.2),(4.1,-5,-5.4))
    seam("Toe cap",trim,.45,(11,-4.7,-3.95),(13,-1.43,-5.35),(17,-.57,-4.05))

# All six tiles have the same 40 x 40 cm projection at 6 pixels per cm.
for index in range(6):
    name="gear"+str(index)
    if selection!=[""] and name not in selection:
        continue
    if index<2:
        helmet(index==1)
    elif index<5:
        pitcher_glove((index-2)*.5)
    else:
        spike()
    render(name,0,0,40,40,6)
