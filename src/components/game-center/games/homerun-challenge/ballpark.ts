import { clamp, FIELD, fenceDistanceAt, lerp, type PlayResult } from '../../shared/baseball-physics';
import { flightPoint, randomStream } from './batting';

type Ctx = CanvasRenderingContext2D;
type Point = [number, number];
const tau = 2 * Math.PI;
function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, tau);
  c.fillStyle = fill;
  c.fill();
}
function path(c: Ctx, points: Point[], color: string, width = 0) {
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  if (width) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  } else {
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
}
function fade(c: Ctx, start: number, end: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, start, 0, end);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

/** 夕暮れの球場。試合中はこのレイヤーを再利用し、観客のちらつきも防ぐ。 */
export function drawBallpark(c: Ctx, w: number, h: number, plateScale: number) {
  const r = randomStream(187);
  const horizon = h * .30;
  c.fillStyle = fade(c, 0, horizon, '#122f5d', '#705579', '#fa8662', '#ffeeae');
  c.fillRect(0, 0, w, horizon);
  for (let i = 0; i < 32; i++) {
    const x = r() * w, y = r() * h * .19;
    ellipse(c, x, y, (r() * .11 + .03) * w, (r() * .006 + .001) * h, '#ffc59525');
  }
  ellipse(c, .68 * w, h * .158, .036 * h, .036 * h, '#ffe6a8');
  for (const [layer, color] of ['#a15e62', '#583854', '#26324b'].entries()) {
    const ridge: Point[] = [[0,horizon]];
    for (let i = 0; i < 100; i++) {
      const v = .18 + .019 * layer + .025 * Math.cos(i / 7 + layer) + .013 * Math.sin(i / 3) - r() * .008;
      ridge.push([i * w / 99, v * h]);
    }
    path(c, [...ridge, [w,horizon]], color);
  }
  for (let i = 0; i < 45; i++) {
    const x = r() * w, y = (.185 + r() * .05) * h;
    c.fillStyle = '#293550'; c.fillRect(x, y, w * .024, h * .09);
    for (let j = 0; j < 4; j++) {
      c.fillStyle = r() > .55 ? '#fed082' : '#49607a';
      c.fillRect(x + j * w * .005, y + h * .006, w * .002, h * .004);
    }
  }
  // 観客席、フェンスとスコアボード
  c.fillStyle = '#132941'; c.fillRect(0, .229*h, w, .09*h);
  const crowd = ['#b17f73', '#7fa2c3', '#fecc7a', '#efe6d6', '#5a596d', '#264577'];
  for (let i = 0; i < 1300; i++) {
    const x = r() * w, row = Math.floor(r() * 6);
    if (x % (w / 10) < w * .006) continue;
    c.fillStyle = crowd[Math.floor(r() * crowd.length)];
    c.fillRect(x, (.231 + row * .008 + r() * .003) * h, .003 * w, .0052 * h);
  }
  c.fillStyle = '#e6af50'; c.fillRect(0,.279*h,w,.006*h);
  c.fillStyle = '#104249'; c.fillRect(0,.285*h,w,.056*h);
  for (let i = 0; i < 35; i++) { c.fillStyle = '#14303d'; c.fillRect(i*w/34, .285*h, 1, .055*h); }
  c.fillStyle = '#112a3a'; c.fillRect(.375*w,.177*h,.25*w,.115*h);
  c.strokeStyle = '#e8bd71'; c.lineWidth = h*.002;
  c.strokeRect(.379*w,.181*h,.242*w,.102*h);
  c.textAlign = 'center';
  c.fillStyle = '#ffe3a5'; c.font = 'bold '+ Math.floor(h*.026)+'px sans-serif';
  c.fillText('HACHINOHE NISHI', w*.5, h*.22, .21*w);
  c.fillStyle = '#e3f7ff'; c.font = 'bold '+ Math.floor(h*.018)+'px monospace';
  c.fillText('1 2 3 4 5 6 7 8 9   R', w*.5, h*.26, w*.21);
  for (const px of [.135,.865]) {
    c.save(); c.translate(w*px,h*.066);
    c.fillStyle = '#252a40'; c.fillRect(-.007*h, 0, .014*h, .166*h);
    c.fillRect(-.067*h, -.03*h, .134*h, .06*h);
    for (let y = -1; y <= 1; y++) {
      for (let x = -4; x <= 4; x++) ellipse(c,x*.014*h,y*.017*h,.0054*h,.0065*h,'#fffddc');
    }
    const glow = c.createRadialGradient(0,0,0,0,0,.15*h);
    glow.addColorStop(0, '#fffec5dd'); glow.addColorStop(.45,'#ffe7b34d'); glow.addColorStop(1,'#ffe7b300');
    c.fillStyle = glow; c.fillRect(-.16*h,-.16*h,.32*h,.32*h);
    c.restore();
  }
  c.fillStyle = fade(c,.33*h,h,'#528544','#3c7b43','#164834');
  c.fillRect(0,.333*h,w,.68*h);
  for (let i = -7; i < 8; i += 2) {
    path(c, [[w*(.5+i*.055),.334*h],[w*(.555+i*.055),.334*h],[w*(.8+i*.3),h],[w*(.5+i*.3),h]],'#dfff8b11');
  }
  const x0 = w/2, y0 = horizon + 1.70 * plateScale;
  const my = horizon + 1.70 * plateScale * 9 / (9 + FIELD.MOUND_TO_PLATE);
  ellipse(c,x0,my,plateScale*.57,plateScale*.085,'#bc8157');
  ellipse(c,x0,my,plateScale*.46,plateScale*.06,'#985c47');
  c.fillStyle = '#f3e3c2'; c.fillRect(x0-plateScale*.095,my-2,plateScale*.19,2);
  ellipse(c,x0,y0+.02*h,w*.61,h*.225,'#87513a');
  ellipse(c,x0,y0+.03*h,w*.61,h*.225,'#ae724e');
  ellipse(c,x0,y0+.03*h,w*.46,h*.177,'#a66848');
  for(let i = 0; i < 1650; i++) {
    c.fillStyle = r() < .5 ? '#f7d2872d' : '#15182325';
    c.fillRect(r()*w,(.34+r()*.66)*h,r()*.01*w,.002*h);
  }
  c.save(); c.translate(x0,y0); c.scale(plateScale,plateScale);
  for(const side of [-1,1]) {
    c.strokeStyle = '#ffedcfcb'; c.lineWidth = .015;
    c.strokeRect(side*.34,-.16,side*1.0,.35);
    path(c,[[.22*side,-.04],[2*side,-.44]],'#ffedcfcb',.019);
  }
  path(c,[[-.216,-.05],[.216,-.05],[.216,.01],[0,.064],[-.216,.01]],'#ffeed5');
  c.restore();
}

// Player art is painted in centimetres, then projected onto the camera plane.
// The same pose rig powers both the waiting animation and live input feedback.
const cloth = ['#5f6876','#a6acaa','#ddd8c7','#faf0d5','#a2a59c'];
const blue = ['#071324','#142744','#365172','#557093','#1e344e'];
const sock = ['#091325','#172743','#2e455d','#3b4b5d','#14283f'];
const red = ['#431b24','#60262a','#832e2f','#ad4d43','#812d34'];
const leather = ['#3b201a','#694130','#9c603d','#c9894d','#65352b'];
const skin = ['#633729','#98553e','#c58860','#efb77d','#995841'];
const shoe = ['#0d1422','#242a35','#4d575e','#5d6570','#202532'];

function contour(c: Ctx, p: string, fill: string | CanvasGradient) {
  const shape = new Path2D(p);
  c.fillStyle = fill;
  c.fill(shape);
}

function pen(c: Ctx, p: string, color: string, width = 1) {
  c.strokeStyle = color; c.lineWidth = width;
  c.stroke(new Path2D(p));
}

function tone(c: Ctx, x0: number,y0: number,x1: number,y1: number, palette: string[]) {
  const g = c.createLinearGradient(x0,y0,x1,y1);
  palette.forEach((color,i) => g.addColorStop(i/(palette.length-1),color));
  return g;
}

const mix = (a: Point,b: Point,f: number): Point => [lerp(a[0],b[0],f),lerp(a[1],b[1],f)];
const plus = ([x,y]: Point, dx: number,dy: number): Point => [x+dx,y+dy];
const smooth = (x: number) => { const v = clamp(x,0,1); return v*v*(3-2*v); };

/** Shaded limb loft. A soft strip of light is perpendicular to its axis, including in bent poses. */
function volume(c: Ctx, a: Point,b: Point, start: number,end: number, palette: string[], fold = false, seam?: string) {
  const length = Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]));
  const dx = (b[0]-a[0])/length, dy = (b[1]-a[1])/length;
  const rad = Math.max(start,end);
  const n: Point = dy < 0 ? [-dy,dx] : [dy,-dx];
  const edge = (p: Point, radius: number) => plus(p,n[0]*radius,n[1]*radius);
  const p0 = edge(a,start), p1 = edge(b,end), p2 = edge(b,-end), p3 = edge(a,-start);
  const halfway = mix(a,b,.45);
  c.fillStyle = tone(c,...edge(halfway,-rad), ...edge(halfway,rad),palette);
  c.beginPath();
  c.moveTo(...p3);
  c.quadraticCurveTo(a[0]-dx*start*.8,a[1]-dy*start*.8,...p0);
  c.bezierCurveTo(...edge(mix(a,b,.28),.98*start), ...edge(mix(a,b,.76),.98*end), ...p1);
  c.quadraticCurveTo(b[0]+dx*end*.76,b[1]+dy*end*.76,...p2);
  c.bezierCurveTo(...edge(mix(a,b,.78),-end*1.05), ...edge(mix(a,b,.27),-start*.93),...p3);
  c.fill();
  if (seam) path(c,[edge(mix(a,b,.18),start*.60),edge(mix(a,b,.62),(start*.38+end*.62)*.87),edge(b,end*.64)],seam,1.2);
  if (fold) {
    for(const f of [.23,.73,.91]) {
      const v = mix(a,b,f), r = lerp(start,end,f);
      const t = edge(v,-r*.58), q = edge(plus(v,dx*5,dy*5),r*.25);
      pen(c,'M'+t+' Q'+plus(v,dx*4,dy*4)+' '+q,'#423b3060',.95);
      pen(c,'M'+plus(t,dx*1.6,dy*1.6)+' Q'+plus(v,dx*6,dy*6)+' '+plus(q,dx*1.6,dy*1.6),'#fff5d7a1',.9);
    }
  }
}

function cleat(c: Ctx, [x,y]: Point, angle: number, size = 1) {
  c.save(); c.translate(x,y); c.rotate(angle); c.scale(size,size);
  contour(c,'M-7,-3 Q-9,0 -7,4 C1,5 9,6 19,4 Q22,0 16,-3 L9,-6 L4,-10 Q-5,-12 -7,-3 Z',tone(c,-7,3,13,-3,shoe));
  pen(c,'M-7,3 Q9,6 20,3','#1c1c24',2.2);
  pen(c,'M1,-6 L6,-5 M4,-4 L10,-3 M8,-2 L13,-1','#d1cbb3',.8);
  pen(c,'M-3,4 L-3,6 M8,5 L8,6 M17,3.5 L17,5.5','#1e2431',1.4);
  c.restore();
}

/** Head profile is independent of helmet; illuminated visor, chinstrap and ear move together. */
function face(c: Ctx, origin: Point, angle: number, pitcher: boolean) {
  c.save(); c.translate(...origin); c.rotate(angle);
  c.scale(pitcher ? .91 : .94,pitcher ? .91 : .84);
  contour(c,'M-8,5 Q-11,1 -10,-7 Q-6,-15 0,-15 C8,-17 12,-11 12,-5 Q13,-1 15,1 L17,4 Q17,6 14,6 L14,9 L12,9 Q12,14 7,15 Q3,16 -1,13 L-9,10 Z',tone(c,-11,2,16,-4,skin));
  contour(c,'M-11,-3 Q-5,-8 -3,-3 L-5,5 L-1,10 L-4,13 Q-11,10 -11,4 Z','#2a2624');
  ellipse(c,1.5,5,3.0,4.2,'#bf805d');
  pen(c,'M2,2 Q-.2,3 1,7 M8,0 Q11,-1 13,0 M11,8.8 L14,8.7','#644037',.95);
  ellipse(c,11.5,1.4,1,.65,'#201f25');
  pen(c,'M13,4.6 L15,4.5','#f1be91',.7);
  if (pitcher) {
    contour(c,'M-13,-6 C-13,-21 9,-21 12,-8 L20,-4 Q18,-1.5 8,-2 L5,-4 Q-4,-2 -13,-6 Z',tone(c,-12,-2,12,-19,red));
    pen(c,'M-12,-7 Q1,-13 13,-7 M3,-16 Q9,-13 10,-8','#d5907a80',1);
    pen(c,'M6,-5 Q16,-5 20,-4','#401e22',.9);
  } else {
    contour(c,'M-14,4 Q-18,-4 -16,-12 Q-15,-21 -5,-24 Q5,-27 13,-20 Q18,-15 17,-9 L21,-7 Q25,-5 22,-4 Q15,-4 10,-5 L8,-2 Q6,-1 4,1 L1,9 Q-2,12 -6,11 L-7,7 Z',tone(c,-18,5,15,-22,blue));
    pen(c,'M-14,-8 Q-12,-19 3,-21 Q11,-22 15,-15','#90a6bf88',1.3);
    pen(c,'M-9,-17 Q-6,-20 2,-21','#dce0c480',1.3);
    pen(c,'M10,-8 Q17,-8 22,-6','#f3ae4b',1.35);
    ellipse(c,-1,3.5,2.3,2.8,'#0c1c31');
    pen(c,'M-4,10 Q3,15 7,13','#28252b',1);
  }
  c.restore();
}

function baton(c: Ctx, start: Point, angle:number, reach:number) {
  c.save(); c.translate(...start); c.rotate(angle);
  contour(c,'M-12,-2.8 L-9,-1.2 Q20,-.9 31,-2.2 L'+(reach-2)+',-3.7 Q'+(reach+3)+',-3.6 '+(reach+4)+',0 Q'+(reach+3)+',3.6 '+(reach-2)+',3.7 L31,2.2 Q20,.8 -9,1.4 L-12,2.8 Z',
    tone(c,0,3.7,0,-3.7,['#553625','#9e693a','#cda467','#ffe9b2','#d6a968']));
  path(c,[[-9,0],[11,0]],'#121826',3);
  for(let i=-8;i<11;i+=3) path(c,[[i,-1],[i-2,1]],'#79827c',.7);
  for(const shift of [-1.7,-.9,.65]) pen(c,'M28,'+shift+' Q'+(reach-18)+','+(shift*.70)+' '+(reach+1)+','+(shift*1.6),'#6c493047',.5);
  c.restore();
}

type Stance = { hip: Point; neck: Point; head: Point; elbows: [Point,Point]; knees: [Point,Point]; feet: [Point,Point]; grip: Point; bat: number; torso: number; turn: number; toes: [number,number]; };
const ready: Stance = {
  hip:[1,-85], neck:[9,-140], head:[17,-157], elbows:[[-28,-132],[23,-109]],
  knees:[[-23,-46],[28,-45]], feet:[[-33,-3],[33,-4]], grip:[-18,-138],
  bat:-2.06, torso:1, turn:0, toes:[.07,.06]
};
const loaded: Stance = {
  hip:[-3,-84], neck:[1,-140], head:[13,-159], elbows:[[-32,-133],[17,-111]],
  knees:[[-26,-46],[35,-51]], feet:[[-34,-3],[37,-11]], grip:[-24,-143],
  bat:-1.81, torso:.98, turn:.02, toes:[.07,.26]
};
function pose(a:Stance,b:Stance,f:number): Stance {
  return {hip:mix(a.hip,b.hip,f),neck:mix(a.neck,b.neck,f),head:mix(a.head,b.head,f),
    elbows:[mix(a.elbows[0],b.elbows[0],f),mix(a.elbows[1],b.elbows[1],f)],
    knees:[mix(a.knees[0],b.knees[0],f),mix(a.knees[1],b.knees[1],f)],
    feet:[mix(a.feet[0],b.feet[0],f),mix(a.feet[1],b.feet[1],f)],
    grip:mix(a.grip,b.grip,f),bat:lerp(a.bat,b.bat,f),torso:lerp(a.torso,b.torso,f),
    turn:lerp(a.turn,b.turn,f),toes:[lerp(a.toes[0],b.toes[0],f),lerp(a.toes[1],b.toes[1],f)]};
}
function shadow(c: Ctx, p: Point, width: number, opacity:number, sx = 3) {
  c.save(); c.translate(...p);
  const g=c.createRadialGradient(0,0,1,0,0,width);
  g.addColorStop(0,'rgba(25,27,33,'+opacity+')'); g.addColorStop(1,'#15121d00');
  c.scale(1,sx/width);
  c.fillStyle=g; c.fillRect(-width,-width,width*2,width*2);
  c.restore();
}

function trousers(c: Ctx, hip: Point, knee: Point, foot: Point, angle: number, side:number, away:boolean, uniform=blue) {
  const cuff = mix(knee,foot,.24);
  volume(c,mix(knee,foot,.17),plus(foot,1,-3),6.1,4.3,sock,false);
  for(const a of [.42,.52]) {
    const p = mix(knee,foot,a);
    path(c,[plus(p,-5,0),plus(p,5,1)], uniform===blue?'#c9a25b':'#ba6a5c',1.6);
  }
  const fabric = away ? ['#525560','#79828a','#adb3ac','#cecdb9','#91938f'] : cloth;
  volume(c,hip,knee,side===0 ? 11.3 : 12.7,8.9,fabric,true,'#354366aa');
  volume(c,mix(hip,knee,.77),cuff,9.6,6.7,fabric,true,'#465472aa');
  pen(c,'M'+plus(cuff,-6.5,0)+' Q'+plus(cuff,0,3)+' '+plus(cuff,6.5,0),'#6c6561',.85);
  cleat(c,foot,angle);
}

function jersey(c: Ctx, hip: Point, neck: Point, turn: number, width: number, pitcher = false) {
  const angle = Math.atan2(neck[0]-hip[0],hip[1]-neck[1]);
  c.save(); c.translate(...hip); c.rotate(angle); c.scale(width,Math.hypot(neck[0]-hip[0],neck[1]-hip[1])/55);
  const pattern = tone(c,-19,-13,20,-38,cloth);
  contour(c,'M-19,2 Q-16,-6 -19,-22 C-24,-38 -22,-49 -14,-52 L-5,-53 Q-.5,-49 7,-53 Q19,-51 23,-40 C22,-32 15,-22 16,-11 L20,1 Q2,8 -19,2 Z',pattern);
  contour(c,'M-19,-35 Q-20,-22 -14,-9 L-17,1 L-10,2 Q-8,-11 -12,-16 Z','#302c342b');
  contour(c,'M16,-42 Q10,-19 13,-8 L19,0 L16,2 Q9,-1 7,-8 Q9,-30 16,-42 Z','#ffebc75e');
  pen(c,'M-13,-51 Q-7,-53 -2,-49 Q4,-48 7,-52',pitcher?'#a44437':'#233951',2);
  pen(c,'M-17,-24 Q-11,-11 -16,-5 M17,-20 Q6,-11 6,-5 M-9,-1 Q0,-2 7,1 M-17,-33 Q-18,-40 -14,-45 M4,-48 Q12,-48 15,-43','#665e5368',.8);
  pen(c,'M-16,-23 Q-10,-13 -15,-5 M18,-20 Q8,-10 7,-5 M-6,-1 Q0,-1 5,1','#ffefccad',.8);
  if(pitcher) {
    pen(c,'M4,-48 Q2,-22 5,1','#7f373b99',1);
    for(let y=-42;y<0;y+=9) ellipse(c,4,y,.7,.7,'#ffecce');
    c.textAlign='center'; c.fillStyle='#84232a'; c.font='bold 11px Georgia'; c.fillText('A',-5,-33);
  } else {
    c.save(); c.transform(1-turn*.35,turn*.20,-turn*.10,1,turn*10,-2);
    c.font='800 7.6px sans-serif'; c.fillStyle='#192f4a'; c.textAlign='center'; c.fillText('NISHI',-1,-38);
    c.font='bold 25px Georgia'; c.fillText('8',0,-13);
    c.restore();
  }
  contour(c,'M-19,.5 Q1,4 16,-.2 L15,3 Q1,6 -18,4 Z',pitcher?'#653036':'#1f3049');
  for(const x of [-12,7]) path(c,[[x,0],[x,4]],'#b8aea0',1.5);
  c.restore();
}

function arm(c: Ctx, shoulder: Point, elbow: Point, wrist: Point, base: string[], near:boolean, pitcher=false) {
  const top = mix(shoulder,elbow,.32);
  volume(c, shoulder, top, near?8.6:7.7, 7.4,cloth,true, near?'#b6ae9eaa':undefined);
  const cuff = mix(shoulder,elbow,.40);
  volume(c,top,cuff,7.3,6.5,cloth);
  volume(c,cuff,elbow,5.9,5.0,pitcher?skin:base);
  volume(c,elbow,wrist,5.0,3.65,pitcher?skin:base);
  if (!pitcher) {
    const wrap = mix(elbow,wrist,.91);
    volume(c,wrap,wrist,3.9,3.9,cloth);
    ellipse(c,...wrist,3.7,4.1,'#dcc8a8');
    pen(c,'M'+plus(wrist,-2,-1.5)+' L'+plus(wrist,2,-.5)+' M'+plus(wrist,-2,.25)+' L'+plus(wrist,2,1.5),'#746c606b',.6);
  }
}

export function drawBatter(c: Ctx,x:number,y:number,scale:number,load:number,swing:number,aimX:number,aimHeight:number) {
  c.save(); c.translate(x,y); c.scale(scale/100,scale/100); c.lineJoin=c.lineCap='round';
  const contactAngle = .11 + clamp((81-aimHeight)/105,-.25,.24);
  const distance = 66;
  // Place the barrel in the plate plane at contact, then work backward to both hands.
  const contactGrip: Point = [aimX-distance*Math.cos(contactAngle),-aimHeight-distance*Math.sin(contactAngle)];
  const contact: Stance = {
    hip:[12,-83], neck:[24,-137], head:[31,-157],
    elbows:[[2,-128],mix([42,-117],plus(contactGrip,17,2),.63)],
    knees:[[-20,-42],[35,-48]], feet:[[-30,-3],[43,-4]], grip:contactGrip,
    bat:contactAngle, torso:.91, turn:.38, toes:[-.26,.04],
  };
  const finish: Stance = {
    hip:[19,-85], neck:[26,-142], head:[35,-162], elbows:[[37,-138],[11,-118]],
    knees:[[-5,-42],[37,-48]], feet:[[-26,-8],[43,-4]], grip:[21,-150],
    bat:2.25, torso:.83, turn:.66, toes:[-.52,.03],
  };
  const queued = pose(ready,loaded,smooth(load));
  const p = swing <= 1 ? pose(queued,contact,smooth(swing)) : pose(contact,finish,smooth(swing-1));
  shadow(c,[4,4],62,.55,8);
  p.feet.forEach(([x0,y0])=>shadow(c,[x0+3,3],20,clamp(.50+y0/30,0,.42),3.6));
  const shoulderA = plus(p.neck,-15,8), shoulderB = plus(p.neck,14,8);
  trousers(c,plus(p.hip,-8,-3),p.knees[0],p.feet[0],p.toes[0],0,true);
  trousers(c,plus(p.hip,9,-2),p.knees[1],p.feet[1],p.toes[1],1,false);
  volume(c,plus(p.neck,1,-1),plus(p.head,-5,7),6,5.7,skin);
  jersey(c,p.hip,p.neck,p.turn,p.torso);
  face(c,p.head,lerp(.12,.01,load),false);
  const batAt = (d: number): Point => plus(p.grip,Math.cos(p.bat)*d,Math.sin(p.bat)*d);
  arm(c,shoulderA,p.elbows[0],batAt(5),blue,false);
  if(swing>.72 && swing<1.25){
    c.beginPath(); c.arc(p.grip[0],p.grip[1],distance,p.bat-.47,p.bat);
    c.strokeStyle='#ffead446'; c.lineWidth=3.3; c.stroke();
  }
  baton(c,p.grip,p.bat,76);
  arm(c,shoulderB,p.elbows[1],batAt(-1),blue,true);
  c.restore();
}

export function drawPitcher(c: Ctx,x:number,y:number,scale:number,phase:number) {
  c.save(); c.translate(x,y); c.scale(scale/100,scale/100); c.lineJoin=c.lineCap='round';
  // Lift with weight on the rear leg. Land the stride before the hand reaches release.
  const gather = smooth(phase/.48);
  const stride = smooth((phase-.47)/.48);
  const drive = smooth((phase-.79)/.21);
  const finish = smooth((phase-1)/.30);
  const high = gather*(1-stride);
  const hip: Point = [-9+stride*14+finish*8,-88+stride*6+finish*5];
  const neck: Point = [-10+drive*20+finish*18,-142+finish*35];
  const foot0: Point = [-19+finish*6,-3-finish*30], foot1: Point = [lerp(13,35,stride)-high*18,-4-high*55];
  const knee0: Point = [-17+stride*4+finish*16,-44-finish*10], knee1: Point = [12+high*14+stride*9,-48-high*49];
  shadow(c,[0,0],45,.53,6); shadow(c,[foot1[0]+3,1],22,.34*(1-high),4);
  trousers(c,plus(hip,-7,2),knee0,foot0,-.07-finish*.75,0,true,red);
  trousers(c,plus(hip,7,2),knee1,foot1,.07+high*.71,1,false,red);
  const head = plus(neck,-1,-19);
  volume(c,neck,plus(head,0,6),6,5,skin);
  jersey(c,hip,neck,finish,.85-drive*.13,true);
  face(c,head,.12+finish*.28,true);
  // Ball and hand are drawn on the same release origin (x -35 cm / y 185 cm).
  const snap = smooth((phase-.66)/.34);
  const release: Point = [-35,-185];
  const hand0: Point = mix([-2-high*10,-128+high*5],[-51,-140],smooth((phase-.48)/.25));
  const hand = mix(mix(hand0, release, snap),[38,-74],finish);
  const elbow = mix(mix([-21,-117],[-44,-151],snap),[4,-95],finish);
  arm(c,plus(neck,-13,8),elbow,hand,red,false,true);
  const glove = plus(neck,12-high*7+stride*9,14+finish*9);
  arm(c,plus(neck,12,7),plus(glove,6,17),glove,red,true,true);
  c.save(); c.translate(...glove); c.rotate(.55-stride*.9);
  contour(c,'M-8,9 Q-14,7 -14,1 L-14,-5 Q-15,-9 -12,-11 L-6,-8 L-5,-14 Q-3,-17 0,-16 L7,-14 Q12,-13 12,-7 L12,1 Q9,11 3,12 Z',tone(c,-14,4,10,-9,leather));
  pen(c,'M-11,6 Q-3,9 1,5 L7,-8 M-5,-9 L-6,0 L0,3 M0,-12 L-1,-4 M3,-12 L3,-6 M7,-10 L6,-5','#e6ad66',.95);
  c.restore();
  if(phase<1){
    ellipse(c,...hand,3.7,3.7,'#e8ded2'); pen(c,'M'+plus(hand,-2,2)+' Q'+plus(hand,-2,0)+' '+plus(hand,-1,-2),'#a44735',.55);
  }
  c.restore();
}

/** 広角カメラ。打球の方向とフェンスは同じ極座標系で描き、左右の打球を画面に収める。 */
export function drawFlight(c: Ctx, w: number, h: number, play: PlayResult, t: number) {
  const trajectory = play.trajectory!;
  const at = (d: number, deg: number, height = 0): Point => {
    const rad = deg*Math.PI/180;
    return [w*(.5+Math.sin(rad)*d*.0048), h*(.915-d*Math.cos(rad)*.0051-height*.0058)];
  };
  c.save();
  c.fillStyle = fade(c,0,h,'#041936','#184257','#154d45'); c.fillRect(0,0,w,h);
  const wall = Array.from({length:91},(_,i) => at(fenceDistanceAt(i-45),i-45));
  const top = Array.from({length:91},(_,i) => at(fenceDistanceAt(i-45),i-45,FIELD.FENCE_HEIGHT));
  path(c, [...wall,at(0,0)], '#256341');
  for(let i = -45; i <= 39; i+=12) path(c,[at(0,0),...wall.slice(i+45,i+52)],'#32724a');
  path(c, [...wall,...top.slice().reverse()], '#1b3649');
  path(c, top, '#f4c65c',2);
  for (let i = 0; i < 6; i++) {
    path(c,wall.map(([x,y])=>[x+(x-w/2)*i*.024,y-h*(.042+i*.018)] as Point),'#56728166',2);
  }
  const base = FIELD.BASE_PATH;
  const bases = [at(0,0),at(base,-45),at(Math.SQRT2*base,0),at(base,45)];
  path(c,[...bases,bases[0]],'#c18458',h*.033);
  ellipse(c,...at(FIELD.MOUND_TO_PLATE,0),h*.021,h*.012,'#c18458');
  for(const side of [-45,45]) {
    path(c,[at(0,0),at(FIELD.FENCE_LINE,side)],'#ffeecb',1.5);
    path(c,[at(FIELD.FENCE_LINE,side),at(FIELD.FENCE_LINE,side,24)],'#ffc656',2.5);
  }
  for(const [x,y] of bases){c.fillStyle='#f7f1d6'; c.fillRect(x-2,y-2,4,4);}
  const pct = t / trajectory.hangTime;
  const ground = play.battedType === 'ground';
  const position = (p:number) => {
    const v = flightPoint(trajectory, Math.min(1, ground ? p*2 : p) * trajectory.hangTime);
    return ground && p>.5 ? {d: lerp(v.d,play.distance,(p-.5)*2),h:Math.abs(Math.sin(p*21))*(1-p)*2}
      : v;
  };
  const now = position(pct);
  const [px,py] = at(now.d,play.sprayAngleDeg,now.h);
  const catchable = play.outcome === 'out';
  const landing = at(play.distance,play.sprayAngleDeg);
  const fielders = [[92,0],[79,-32],[79,32],[36,-17],[36,17],[30,-41],[30,41],[18,0]];
  const players = fielders.map(([d,deg])=>at(d,deg));
  const distances = players.map(([x,y])=>Math.hypot(x-landing[0],y-landing[1]));
  const nearest = distances.indexOf(Math.min(...distances));
  players.forEach(([x,y],i)=>{
    const move = i===nearest ? clamp((pct-.1)/.87,0,1) * (catchable ? 1 : .5) : 0;
    const u=lerp(x,landing[0],move), v=lerp(y,landing[1],move);
    ellipse(c,u,v+1,5,2,'#12263880');
    path(c,[[u-1,v],[u,v-5],[u+2,v]],'#fff0d4',2);
    ellipse(c,u,v-7,2.5,2,'#ea5a39');
  });
  ellipse(c,...at(now.d,play.sprayAngleDeg),5,2,'#101429a8');
  const trail: Point[] = [];
  for(let i=0;i<=30;i++){
    const v=position(pct*i/30);
    trail.push(at(v.d,play.sprayAngleDeg,v.h));
  }
  path(c,trail,'#ffdb87a0',2.5);
  ellipse(c,px,py,8,8,'#fff88940'); ellipse(c,px,py,4,4,'#ffffff');
  c.textAlign='center'; c.font='bold '+ Math.max(14,h*.042)+'px sans-serif';
  c.fillStyle='#ffdb77'; c.fillText(Math.round(now.d)+' m',w/2,h*.085);
  c.font='bold '+Math.max(11,h*.03)+'px sans-serif'; c.fillStyle='#e3ecfd';
  c.fillText('初速 '+play.exitVelocityKmh+' km/h    角度 '+play.launchAngleDeg+'°',w/2,h*.148);
  c.restore();
  return {x:px, y:py, distance: now.d};
}
