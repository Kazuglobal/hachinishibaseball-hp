import { PITCHER_ART_SCALE, PITCHER_HAND_BALL_RADIUS } from '../games/strike-pitching/pitch-model';
import { BALLPARK_LIGHT } from './ballpark-light.generated';
import { battingGripPoints, type BatPose, type PitchPose, type Point } from './player-motion';
import type { UniformId } from './uniform-preference';
import { CLASSIC_PINSTRIPE_MARK } from './photo-uniform-mark';
import { paintPitcherFaceFront, paintPitcherNape } from './pitcher-face';
export { CLASSIC_PINSTRIPE_MARK } from './photo-uniform-mark';

/**
 * Bespoke game art, built on projected anatomical landmarks rather than fixed
 * sprites. Local dimensions are cm. Use only static path data in the cache;
 * free-form animation coordinates are transformed with the canvas instead.
 */
type C = CanvasRenderingContext2D;
type Ink = string | CanvasGradient;
type Body = PitchPose | BatPose;
type Kit = { trim: string; knit: string[]; cap: string[]; accent: string; pants: string[]; shade: string[] };
type Light = typeof BALLPARK_LIGHT[keyof typeof BALLPARK_LIGHT];

const white = ['#586677','#a5b0b7','#e6e6d9','#fff1d3'];
const shade = ['#364859','#6a7a89','#b5bfc6','#e2dfc9'];
const home:Kit = {
  pants: white, shade,
  trim: '#172d48', knit: ['#08172b','#1e3551','#405773','#233b53'],
  cap: ['#738ca5','#243f60','#10243d','#09182c'], accent: '#efba61',
};
const away:Kit = {
  pants: white, shade,
  trim: '#782735', knit: ['#321e2a','#6f2437','#a34949','#682836'],
  cap: ['#c66b52','#a3393d','#661f30','#371e2b'], accent: '#f3c6a3',
};
const opposingBlue:Kit = { ...home, pants:white, shade };
const visiting=(kit:Kit)=>kit===away || kit===opposingBlue;
const visitors=(user:UniformId)=>user==='gray-red' ? opposingBlue : away;
const striped:Kit = {
  trim:'#202c49', accent:'#e7ebf1',
  knit:['#14192b','#202a44','#303b59','#25324d'], cap:['#4d586e','#303b54','#1a233a','#141c2e'],
  pants:['#8992a9','#bdc4d1','#e8ecf1','#fffefc'], shade:['#5b657e','#9ca8bc','#c7d0de','#e8eaf0'],
};
const scarlet:Kit = {
  trim:'#a5253b', accent:'#f0eae7',
  knit:['#480f26','#77152f','#9a2e47','#831a36'], cap:['#bc6069','#a03c50','#78283e','#552136'],
  pants:['#7b7e87','#a8a9af','#c7c9cc','#e5e5e3'], shade:['#636973','#91969f','#b5b8be','#d8d9d9'],
};
// Off-white and navy match the photo-derived kit.
const photoStripe:Kit = {
  trim:'#2c3b59', accent:'#f6f7f8',
  knit:['#151b2c','#23283d','#343e57','#272f46'],
  cap:['#5c667a','#404c66','#2a354c','#20283b'],
  pants:['#8d96b0','#bac5d8','#eef1f7','#fffefd'],
  shade:['#6d7993','#a4adc5','#d7dfea','#eff1f8'],
};
const kits:Record<UniformId,Kit> = { 'classic-pinstripe':photoStripe, classic: home, 'gray-red': scarlet };
const tailored=(kit:Kit)=>kit===striped || kit===scarlet || kit===photoStripe;
const skin = ['#6e3d37','#ae6347','#df9366','#ffd49c'];
const cache = new Map<string, Path2D>();
// Each camera owns one transparent equipment sheet. The canvas is the weak
// key so navigating back to the clubhouse releases both without a global cache.
const equipment=new WeakMap<C,HTMLImageElement>();
export function useEquipment(c:C,image:HTMLImageElement) {
  equipment.set(c,image);
}

function accessory(c:C,frame:number) {
  const art=equipment.get(c);
  if(art?.naturalWidth!==1440 || art.naturalHeight!==240) return false;
  c.drawImage(art,frame*240,0,240,240,-20,-20,40,40);
  return true;
}
function path(d: string) {
  let p = cache.get(d);
  if (!p) {
    p = new Path2D(d);
    // Per-frame finger positions and cloth folds must not accumulate across innings.
    if (cache.size < 512) cache.set(d, p);
  }
  return p;
}
function fill(c:C, color:Ink, d:string) { c.fillStyle = color; c.fill(path(d)); }
function line(c:C, color:Ink, w:number, d:string) {
  c.strokeStyle = color; c.lineWidth = w; c.stroke(path(d));
}
function oval(c:C, color:Ink, x:number, y:number, a:number, b:number, angle=0) {
  c.beginPath(); c.ellipse(x,y,a,b,angle,0,2*Math.PI); c.fillStyle=color; c.fill();
}
function ramp(c:C, x0:number,y0:number,x1:number,y1:number,colors:readonly string[]) {
  const g=c.createLinearGradient(x0,y0,x1,y1);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g;
}
// Pinstripes follow the same local transforms and silhouettes as the fabric,
// so they turn with the thigh, shoulder and trunk rather than sliding in screen space.
// Each pattern is a single, reusable path with slight curvature around the folds.
// Fine printed pinstripes curve with the projected tailoring and fold under
// the seams. Keep the line contrast well below the shirt number and white ball.
const stripes = {
  shirt: Array.from({length:12},(_,i)=>{
    const x=-22.4+4.05*i, edge=x/23;
    return `M${x*1.03} -57 C${x*1.12-1.8} -46 ${x*.93+2} -35 ${x*.96+.9} -27 S${x*.76-1.9} -13 ${x*.85-1.9} -9 Q${x*.93-2-edge} -5 ${x*.9} 4`;
  }).join(' '),
  sleeve:'M-10 -10 Q-10 3 -7.6 20 M-6 -10 Q-6.5 5 -4.2 20 M-2 -10 Q-1.4 4 -.8 20 M2 -10 Q3 4 2.6 20 M6 -10 Q8 4 5.7 20 M10 -10 Q12 4 8.9 20',
  thigh: 'M-12 -5 Q-13 11 -9 35 L-10 47 M-8 -5 Q-9.2 17 -5.7 31 L-6.3 47 M-4 -5 Q-5.1 18 -2.8 31 L-2.8 47 M.4 -5 Q.1 13 .8 30 L.8 47 M4.5 -5 Q6 15 4.4 33 L4.7 47 M8.6 -5 Q10.2 16 7.8 33 L8.4 47 M12.7 -5 Q14.2 18 11 32 L12 47',
  seat:'M-16 -4 Q-17 7 -14 22 M-12 -4 Q-14 6 -10 22 M-8 -4 Q-9 8 -6 22 M-4 -4 Q-5 8 -2 22 M0 -4 Q0 8 1 22 M4 -4 V22 M8 -4 Q9 8 8 22 M12 -4 Q14 8 11 22 M16 -4 Q17 8 14 22',
};
// Tightly spaced threads are visible on full sleeves and trouser legs in the
// reference. Follow the fabric grain for each moving panel, never screen X.
const photoPinstripes = {
  shirt:Array.from({length:18},(_,i)=>{
    const x=(i-8.5)*2.55;
    return `M${x*1.05} -56.5 C${x*1.17-1.4} -49 ${x*1.10+1.6} -38 ${x*.98+.7} -28 S${x*.82-1.8} -13 ${x*.89-1.5} -8.8 Q${x*.9-1.65} -4 ${x*.91} 4`;
  }).join(' '),
  sleeve:'M-10.6 -15 Q-10.8 3 -8.9 20 M-8 -15 Q-8.2 4 -6.8 20 M-5.4 -15 Q-5.5 5 -4.5 20 M-2.8 -15 Q-2.7 5 -2.4 20 M0 -15 Q.75 5 .05 20 M2.65 -15 Q3.65 5 2.52 20 M5.3 -15 Q6.8 5 4.81 20 M7.9 -15 Q9.45 5 7.1 20 M10.5 -15 Q12.4 4 9.4 20',
  thigh:Array.from({length:11},(_,i)=>{
    const x=(i-5)*2.6;
    return `M${x} -5 Q${x*1.13-.4} 12 ${x*.83-.2} 28 Q${x*.75-.3} 38 ${x*.81-.3} 46.5`;
  }).join(' '),
  seat:Array.from({length:15},(_,i)=>{
    const x=(i-7)*2.52;return `M${x} -4 Q${x*1.09} 6 ${x*.89} 22`;
  }).join(' '),
};
function cloth(c:C,kit:Kit,color:Ink,outline:string,panel:keyof typeof stripes) {
  fill(c,color,outline);
  if (kit===photoStripe) {
    c.save(); c.clip(path(outline));
    const ink=ramp(c,0,-55,18,12,['#37476875','#2b395967','#26364e9c']);
    line(c,ink,panel==='shirt'?.40:.36,photoPinstripes[panel]);
    c.restore();
  } else if (kit===striped) {
    c.save(); c.clip(path(outline));
    line(c,'#26375a80',panel==='shirt'?.37:.40,stripes[panel]);
    c.restore();
  }
}
// Interlocked initials, outlined as paths so tiny side views don't depend on fonts.
const crest='M-5.4 -5.8 L-1.95 -5.05 L2.35 1.5 V-3.9 L1.2 -4.4 L1.2 -5.4 L5.5 -5.8 V-4.6 L4.55 -4 V5.45 L2.65 5.45 L-2.35 -2.6 V3.95 L-.95 4.45 V5.5 L-5.45 5.8 V4.7 L-4.35 4.05 V-4.25 L-5.4 -4.65Z';
// Draw individual bevelled block letters to avoid font substitution on the field.
const nishi=[
  'M0 0 H2 L5 5.3 V1.2 H4 V0 H7 V1.2 H6.2 V8.6 H4.7 L1.7 3.3 V7.25 H2.75 V8.6 H0 V7.25 H.55 V1.2 H0Z',
  'M0 0 H3.8 V1.4 H2.7 V7.15 H3.8 V8.6 H0 V7.15 H1.1 V1.4 H0Z',
  'M1.15 0 H4.85 L6 .95 V2.25 H4.5 V1.55 H1.65 V3.45 H4.8 L6 4.5 V7.55 L4.85 8.6 H1.15 L0 7.55 V6.15 H1.55 V7.05 H4.45 V4.95 H1.15 L0 3.95 V1Z',
  'M0 0 H3.1 V1.35 H2.3 V3.5 H4.85 V1.35 H4 V0 H7.05 V1.35 H6.4 V7.25 H7.05 V8.6 H4 V7.25 H4.85 V5 H2.3 V7.25 H3.1 V8.6 H0 V7.25 H.72 V1.35 H0Z',
  'M0 0 H3.8 V1.4 H2.7 V7.15 H3.8 V8.6 H0 V7.15 H1.1 V1.4 H0Z',
];
function photoBadge(c:C,x:number,y:number,sx:number,sy:number,color:string,mirrored=false) {
  c.save(); c.translate(x,y); c.scale(mirrored?-sx:sx,sy);
  fill(c,color,CLASSIC_PINSTRIPE_MARK);
  c.restore();
}
function frontBadge(c:C,kit:Kit,mirrored:boolean) {
  c.save();
  if(kit===photoStripe) {
    // Wearer-left chest, below the collar and clear of the button line.
    photoBadge(c,mirrored?-10:10,-34.5,1.22,1.26,'#293956',mirrored);
  } else if(kit===striped) {
    c.translate(8.5,-36.8); c.scale(mirrored?-1.25:1.25,1.25);
    fill(c,kit.trim,crest);
    line(c,'#67718788',.39,crest);
  } else {
    c.translate(mirrored?16.15:-16.15,-41.8); c.scale(mirrored?-.97:.97,1);
    nishi.forEach((glyph,i)=>{
      c.save(); c.translate([0,8.8,14.2,22.1,31][i], [1.35,.3,0,.32,1.35][i]);
      line(c,'#f7efec',1.65,glyph);
      line(c,'#792339',.51,glyph); fill(c,kit.trim,glyph);
      c.restore();
    });
  }
  c.restore();
}
function neckline(c:C,kit:Kit) {
  if(tailored(kit)) {
    fill(c,kit.knit[1],'M-8.8 -1.9 Q-.5 2.6 8.5 -1.8 L8.2 2.6 Q-.3 7.3 -8.3 2.4Z');
    line(c,kit.knit[2],.57,'M-8.1 1.7 Q0 5.7 7.7 1.75');
  } else {
    fill(c,kit.trim,'M-8.5 -1 Q0 3.5 8.5 -1 L8 3 Q0 7 -8 3Z');
    line(c,kit.accent,.55,'M-8.1 1.5 Q0 5.6 8.1 1.5');
  }
}

const add = ([x,y]:Point,dx:number,dy:number):Point => [x+dx,y+dy];
const mix = ([x,y]:Point,[a,b]:Point,f:number):Point => [x+(a-x)*f,y+(b-y)*f];
const dist = (a:Point,b:Point) => Math.hypot(b[0]-a[0], b[1]-a[1]);

/** Orient the local Y axis down a bone. X widths preserve volume when bent. */
function bone(c:C,a:Point,b:Point,s:number,length:number,minScale=.12) {
  const dx=b[0]-a[0], dy=b[1]-a[1];
  c.save(); c.translate(...a); c.rotate(Math.atan2(-dx,dy));
  c.scale(s, Math.max(s*length*minScale,Math.hypot(dx,dy))/length);
  // A continuous key direction, no flipping highlights as the arm arcs.
  return (dy*.9+dx*.44)/(Math.hypot(dx,dy)||1);
}
function light(c:C,w:number,k:number,palette:string[],mid=7) {
  // Centre light on the muscle belly instead of the joint. Nearly horizontal
  // limbs also pick up the sky, rather than becoming a flat shadow.
  const y = w*(1.25-Math.abs(k));
  return ramp(c,-w*k,mid+y,w*k,mid-y,palette);
}

const batterSkin = ['#66423c','#986453','#bd8769','#dec0a4'];
let batterWeave: HTMLCanvasElement | undefined;
/** A tiny reusable signed-value surface grain. No per-frame sampling, no
 * sparkle, and it stays attached to the garment in the moving rig. */
function surfaceGrain(c:C,outline:string,x:number,y:number,w:number,h:number,opacity:number) {
  if (!batterWeave) {
    const tile=document.createElement('canvas'); tile.width=32; tile.height=32;
    const g=tile.getContext('2d');
    if (!g) return;
    const ink=g.createImageData(32,32);
    let state=739;
    for (let i=0;i<ink.data.length;i+=4) {
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      const q=state>>>24, light=q>132;
      ink.data[i]=light?242:33; ink.data[i+1]=light?226:51; ink.data[i+2]=light?207:66;
      ink.data[i+3]=Math.min(120,Math.abs(q-128));
    }
    g.putImageData(ink,0,0); batterWeave=tile;
  }
  c.save(); c.clip(path(outline)); c.globalAlpha*=opacity;
  c.drawImage(batterWeave,x,y,w,h); c.restore();
}

/** Viewed from the mound the batter looks nearly into the camera, then
 * turns towards the ball. Keep the eye line, ear guard and brim together. */
function batterHelmetFront(c:C,p:BatPose,kit:Kit,mirrored:boolean) {
  const key=BALLPARK_LIGHT.pitching.keyX*(mirrored?1:-1);
  const yaw=p.headYaw, side=Math.sin(yaw), pitch=Math.max(-.16,Math.min(.45,-p.headTilt));
  const guard='M-12.9 -6 Q-13.8 2 -11.5 6.8 Q-9.4 10.8 -6.6 9.1 Q-4.9 8 -5.45 4.1 L-6.5 -5Z';
  c.save(); c.scale(-1,1); c.translate(-1.5*side,-.5);
  fill(c,ramp(c,-13,2,-6,2,kit.cap),guard);
  c.restore();
  c.save();
  c.translate(0,2*pitch);
  c.scale(1,1-.13*pitch);
  paintPitcherFaceFront(c,yaw,key,Math.min(1,Math.max(0,pitch*3)));
  c.restore();
  c.save(); c.translate(4.4*side,.2);
  fill(c,ramp(c,-13,0,-6,2,kit.cap),guard);
  oval(c,'#c2cfde57',-9.3,3.7,1.85,2.6,-.12);
  oval(c,'#101524',-9.26,3.54,1.36,2.11,-.12);
  line(c,'#ebdcc578',.52,'M-12.43 -.8 Q-12.7 6.3 -10 8.17');
  c.restore();
  c.save(); c.translate(0,1.6*pitch);
  const shell='M-13.1 -2.9 C-13.7 -11.4 -8.8 -16.7 -.9 -16.8 Q10 -17.1 12.4 -9.2 Q13.7 -6 12.7 -2.9 Q-.9 -5 -11.1 -2.1Z';
  fill(c,ramp(c,key*5,-16,-key*6,-1,kit.cap),shell);
  c.save(); c.clip(path(shell));
  const sky=c.createRadialGradient(key*6,-12,.6,key*6,-12,11);
  sky.addColorStop(0,'#f6f6ed94');sky.addColorStop(.32,'#c1d0e43d');sky.addColorStop(1,'#a3bad100');
  fill(c,sky,shell);
  c.translate(side*10,0); c.scale(Math.cos(yaw),1);
  line(c,'#14203294',.92,'M-8 -12.6 L-7.1 -10 M7.7 -12.5 L7.1 -9.8 M-6 -14 L-5.6 -12 M5.8 -13.9 L5.5 -12');
  line(c,'#d4e8fd68',.46,'M-9 -12.7 L-8.2 -10.4 M7 -12.6 L6.2 -10');
  fill(c,'#fff3da','M-3.1 -7.2 V-12.4 H-1.34 L0 -10.25 L1.45 -12.4 H3 V-7.2 H1.56 V-10 L0 -8 L-1.6 -10 V-7.2Z');
  c.restore();
  c.save();c.translate(side*10.6,-4+2.9*pitch);c.rotate(.13*side);c.scale(1-.16*side,1);
  const visor='M-11.4 -.35 Q-8.76 -2.76 -.54 -2.69 Q9.9 -2.66 12 -.8 Q13 .9 10.24 1.44 Q-.14 3.42 -10.25 1.25 Q-12.1 .83 -11.4 -.35Z';
  fill(c,ramp(c,0,-2.74,0,2.3,[kit.cap[0],kit.cap[1],kit.cap[2],'#111a2b']),visor);
  line(c,'#d6dfed89',.5,'M-10.4 -.27 Q-4 -3.59 8.1 -1.2');
  line(c,'#141b29',.57,'M-10 1.2 Q.8 3.34 11 1.1');
  c.restore(); c.restore();
}

function portrait(c:C,p:BatPose,s:number,kit:Kit,dir:number,mirrored:boolean) {
  const detail=p.detail;
  const tone=detail ? batterSkin : skin;
  const chin = add(p.head,-2*s*dir,5*s);
  const k=bone(c,add(p.neck,0,7*s),chin,s,20);
  fill(c,light(c,9,k,tone),'M-7 2 Q-5 9 -7 22 L6 22 Q5 7 7 2 Q0 0 -7 2 Z');
  fill(c,'#52263566','M-7 22 L6 22 L6 11 Q0 6 -7 12Z');
  c.restore();
  c.save(); c.translate(...p.neck);
  c.rotate(Math.atan2(p.neck[0]-p.hip[0],p.hip[1]-p.neck[1])); c.scale(s,s);
  neckline(c,kit);
  c.restore();
  c.save(); c.translate(...p.head); c.rotate(p.headTilt); c.scale(s*dir,s);
  if(!detail) {
    batterHelmetFront(c,p,kit,mirrored);
    c.restore();
    return;
  }
  c.transform(1-.12*detail.gaze,detail.headPitch*.26,.045+detail.headPitch*.19,1,detail.gaze,-.7*detail.gaze);
  // Profile: brow, nose, philtrum, lips, chin and mandible, not a round icon.
  const face='M-10 6 Q-14 -2 -9 -10 Q0 -16 9 -9 L10.7 -4 L10.5 -.4 Q10 .5 11 1.4 L13.3 4 Q13.6 5 11 5.3 L11.3 6.6 L10.9 7.1 L11.2 8 L10.3 8.8 Q11 11.5 9 12 L6.8 12.2 Q3 11 -1 8.7 L-6 8.6Z';
  fill(c,ramp(c,-8,9,13,-2,tone),face);
  const cheek=c.createRadialGradient(7,4,.4,7,4,6.6);
  cheek.addColorStop(0,'#dfb590b0'); cheek.addColorStop(1,'#c5806700');
  fill(c,cheek,face);
  fill(c,ramp(c,0,4,1,13,['#64505200','#51353582']),
    'M-6 7 Q1 6 6 8 Q9 10 10.1 9.2 L10 12 L6.8 12.2 Q3 11 -1 8.7 L-6 8.6Z');
  surfaceGrain(c,face,-13,-11,27,24,.2);
  fill(c,'#68382f75','M-5 -5 Q4 -9 11 -5 L10.7 1 L6 .3 L3 5 L-1 4 L1 9 L-4 8Z');
  line(c,'#fbc791',.56,'M10.8 2 L12.7 4 M8.4 8 Q10 8.3 10.7 8');
  line(c,'#6b3931',.63,'M10 5 L11.7 4.9 M7.8 7 Q9.2 6.6 11 7 M8 9 L9.5 9.1');
  fill(c,'#dab99f','M5.6 .1 Q7.1 -.8 9.3 .25 Q7.9 1.7 5.6 .1Z');
  oval(c,'#211b22',8+detail.gaze*.78,.29+.3*detail.headPitch,.84,.62);
  oval(c,'#fff9de9c',8.3+detail.gaze*.78,.06,.19,.18);
  line(c,'#261c24',.64,'M5.2 .2 Q6.9 -.8 9.45 .1');
  line(c,'#34211f',.98,'M4.2 -2 Q6.5 -2.8 9.3 -1.35');
  line(c,'#914c35',.37,'M6 1.4 L8.8 1.8 M8.9 1.9 L9.1 3.7');
  fill(c,'#34262a','M-11 -6 Q-13 1 -9 7 L-7.8 6 L-7.4 8 L-5.5 6 L-5 8 L-3.5 5 L1 4 L2 -1 L6 -5Z');
  // Shadow cast from the bill, and the narrow warm reflected edge on the brim.
  fill(c,'#25192956','M-8 -5 H12 L10 0 L4 -1 L-2 1Z');
  const crown='M-12 2 C-17 -7 -12 -15 -4 -16 Q5 -18 11 -12 Q14 -9 13 -5 L9 -4 L6 -4 Q3 -4 3.1 2 Q4 9 -1 9.4 Q-5 9 -6 4.1Z';
  // As the head turns toward the field, the ear guard overlaps the cheek.
  const turn=detail.gaze;
  c.translate(3.12*turn,-.53*turn); c.scale(1-.09*turn,1);
  const fitted=accessory(c,0);
  if(fitted) {
    line(c,kit===scarlet?striped.trim:kit.trim,.89,'M-.2 8 Q1.7 11.4 6.4 12.1');
  } else {
    // The grey/red kit has a navy batting helmet, but keeps the red field cap.
    const helmetColors = kit===scarlet ? striped.cap : kit.cap;
    fill(c,ramp(c,-3,-16,-8,7,helmetColors),crown);
    const reflected=c.createRadialGradient(-5,-12,1,-5,-12,14);
    reflected.addColorStop(0,'#b3c6d66b'); reflected.addColorStop(1,'#a9c5d400');
    fill(c,reflected,crown);
    line(c,'#b5cad266',.54,'M-10 -10 Q-8 -13 -2 -13.8 M2 -14 L3.2 -13.9 M6 -12.5 L8 -11.2');
    surfaceGrain(c,crown,-17,-18,34,28,.15);
    line(c,'#021428aa',1.2,'M-9 -7 L-6 -7 M-8 -4.6 L-5 -4.6 M-7 -2.4 L-5 -2.5');
    oval(c,'#9bb6cf55',-1,3.4,2.33,2.9,.16); oval(c,'#081423',-1,3.1,1.63,2.3,.16);
    line(c,kit===scarlet?striped.trim:kit.trim,.8,'M-1 9 Q1.7 11.4 6.4 12.1');
  }
  if (kit===photoStripe) {
    c.save(); c.clip(path(crown));
    photoBadge(c,7.85,-9.7,.52,.58,'#fffefa',mirrored);
    c.restore();
  } else if (kit===striped || kit===scarlet) {
    c.save(); c.clip(path(crown));
    c.transform(.51,-.06,.06,.61,8.6,-9.4);
    if(mirrored) c.scale(-1,1);
    fill(c,'#fff7eb',crest); c.restore();
  }
  if(!fitted) fill(c,kit===scarlet?'#172339':kit.trim,'M5 -5.8 Q11 -7 18 -4 Q19 -2 16 -2.4 L7 -3.3Z');
  if(!fitted) line(c,kit===scarlet?'#70809a':kit.accent,.66,'M7 -5.5 Q13 -5.7 17.8 -3.7');
  c.restore();
}

/** Continuous hip, thigh-to-knee tuck and stirrup. Place the cleat on
 * the projected sole, not the ankle, to keep heel lift driven by the toe. */
function leg(c:C,p:Body,i:0|1,s:number,dir:number,kit:Kit,side=0) {
  const hip=add(p.hip,(i?8:-8)*s*dir*(1-.74*side),(3+(i?2:-2)*side)*s), knee=p.knees[i], foot=p.feet[i];
  const fabric=i?kit.pants:kit.shade;
  let k=bone(c,knee,foot,s,42);
  fill(c,light(c,6,k,kit.knit,18),'M-6 4 Q-7 15 -5 23 L-3.5 39 L4 39 Q2.6 33 5.7 21 Q8.1 14 6.8 4Z');
  if(kit===home || visiting(kit)) line(c,kit.accent,1.3,'M-6.2 12 Q0 14 6.5 12 M-6.1 15 Q0 17 6.4 15');
  line(c,'#ffffff47',.51,'M4.7 18 Q3.2 23 3.3 28 M-2 36 Q.1 35 3.4 36');
  if(kit===photoStripe) {
    // Photo trousers sit below the knee, exposing solid navy lower socks.
    cloth(c,kit,light(c,8,k,fabric,5),'M-8 -.8 Q-8.4 6.3 -6.7 13.3 Q0 15.4 6.7 13.3 Q8.5 7.6 8 -.8 Q0 -7.4 -8 -.8Z','seat');
    line(c,'#6672868a',.63,'M-6.65 13 Q0 15.5 6.6 13.25');
    line(c,'#f5f1edb2',.55,'M-6.5 12.2 Q.5 14.4 6.5 12.4');
  } else {
    cloth(c,kit,light(c,8,k,fabric,3),'M-8 0 Q-8 4 -7.1 8.5 Q0 12 7.3 8.6 L8 0 Q1 -9 -8 0Z','seat');
    line(c,'#475064',.74,'M-7.1 8.5 Q0 11.3 7 8.4');
    fill(c,'#3b3e5244','M-8 3 L5 7.5 L-7 5.4Z');
  }
  c.restore();
  k=bone(c,hip,knee,s,41);
  cloth(c,kit,light(c,12,k,fabric,21),
    'M-7 -3 Q-13 -3 -12 10 L-12.6 14 L-10.1 26 L-10.6 28 L-9.5 31 L-9.7 36 Q-9 45 0 45.4 Q10 45 9 36 L9.9 31 L9.4 26 Q12.9 18 12.1 6 Q11 -4 4 -4Z','thigh');
  if(kit===photoStripe) {
    fill(c,ramp(c,-14,14,5,17,['#39486141','#39486100']),
      'M-12.5 12 Q-5 7 9 11 Q-4.1 12.3 -8.9 17.8 Q-7.4 20.5 -6.8 23.6 Q-11 20 -12.5 12Z');
    fill(c,ramp(c,7,28,0,36,['#3948612b','#39486100']),
      'M10.7 24 Q8.1 33 1.8 37 Q5.8 37.2 8.6 35.7Z');
  } else {
    fill(c,'#26324437','M-11 15 Q-6 9 5 10 Q-6 12 -8 16 L-7 23Z M10 24 L7.6 34 L.1 36 L6 32Z M-9.8 27 Q-4 31 3 34 L-8 31Z');
  }
  c.save(); c.scale((i?-1:1)*dir,1);
  line(c,kit===photoStripe?'#5f6a8271':kit===scarlet?'#52596992':kit.trim,kit===photoStripe?.50:.71,'M-8 -1 Q-10 9 -8.6 13 L-6.2 27 L-7.4 31 L-7.2 37');
  c.restore();
  line(c,kit===photoStripe?'#f7f6f761':'#fff5dd94',.51,'M-6 29 L2 33 M-7 32 Q-3 35 .2 35 M8 17 L8.3 23 M-8.7 10 Q-6 8 1 9');
  line(c,kit===photoStripe?'#393e563b':'#393e565e',.71,'M-8 36 Q-1 39 4 37 M3 25 Q5 24 9 21 M-4 5 L-8.6 8');
  c.restore();
  // Rotate around the ankle, preserving the push-off stud's lever arm.
  // The lead shoe foreshortens as it opens to the target and stays planted.
  const pitcher='hand' in p;
  const open=p.plant;
  const length=i===0 ? (pitcher ? .77 : 1) : .95-.35*open;
  c.save(); c.translate(...foot); c.rotate(p.toes[i]); c.scale(dir*s,s);
  c.transform(length, i===1 ? (pitcher && p.leadGround!==undefined ? -.075:.045)*open : 0,0,1,0,0);
  if(accessory(c,5)) { c.restore();return; }
  fill(c,ramp(c,0,-9,0,3,['#485662','#182737','#0b1420']),
    'M-7 1 Q-8 -4 -6 -9 L0 -8 L4 -10 Q9 -5 13 -4.2 Q20 -3 18 1.2 Q12 3 1 1.9 L-6 2Z');
  fill(c,'#19202b','M-7 1.5 Q0 1.6 7 1.5 L18 .3 L17 2.1 L7 3.2 L-7 2.7Z');
  line(c,'#c7c6b7',.76,'M-6 1.5 Q8 2 18 .5 M2 -7 L6 -7.4 M3 -5.5 L8 -5.9 M5 -4 L9 -4.6');
  line(c,tailored(kit)?'#747a7b':'#708598',1.1,'M-3 -5 L.8 -2 L4 -4.2 M11 -3 L15 -2');
  line(c,'#0b1825',1.48,'M-4 2 L-4 3.4 M.3 2 L.3 3.5 M10 2 L10 3.6 M15 2 L15 3.3');
  c.restore();
}

/** A jersey panel wraps away at the side; never leave a face-on number
 * or chest crest centered on an edge-on body. */
export function pitcherJerseyProjection(yaw:number) {
  const face=Math.max(0,Math.cos(yaw));
  const turn=Math.sin(yaw);
  return {
    x:-21*turn,
    width:.07+.93*face,
    opacity:Math.min(1,face*1.75),
    side:Math.abs(turn),
  };
}

/** Shirt follows the hip-to-neck axis. The raised shoulder and sleeve
 * follow their own contact points rather than rotating the whole shirt. */
// One set of block numbers for both teams. The jersey rotates under the number
// and mirrored rigs reflect the panel back before painting a legible digit.
const numerals = [
  '',
  'M-6 -28 L0 -32 H2 V-10 M-5 -9 H8',
  'M-6 -25 V-29 L-3 -32 H3 L6 -29 V-23 L-6 -14 V-9 H7',
  'M-6 -27 V-29 L-3 -32 H3 L6 -29 V-24 L3 -21 H-2 M3 -21 L6 -18 V-12 L3 -9 H-3 L-6 -12 V-15',
  'M4 -9 V-32 H1 L-6 -20 V-17 H8',
  'M6 -32 H-6 V-22 H3 L6 -19 V-12 L3 -9 H-3 L-6 -12 V-14',
  'M5 -30 L3 -32 H-3 L-6 -29 V-12 L-3 -9 H3 L6 -12 V-18 L3 -21 H-6',
  'M-6 -27 V-32 H6 V-29 L-3 -9',
  'M-3 -32 H3 L6 -29 V-24 L3 -21 H-3 L-6 -24 V-29 Z M-3 -21 H3 L6 -18 V-12 L3 -9 H-3 L-6 -12 V-18 Z',
  'M-5 -11 L-3 -9 H3 L6 -12 V-29 L3 -32 H-3 L-6 -29 V-24 L-3 -21 H6',
];

function torso(c:C,p:Body,s:number,kit:Kit,lighting:Light,mirrored:boolean,photoFront=false,jersey=8) {
  const detail = 'detail' in p ? p.detail : undefined;
  const delivery = 'delivery' in p ? p.delivery : undefined;
  // The sleeve rotates about the glenohumeral joint. Connect the shoulder
  // cap to the collar and rib cage even at maximum abduction and tilt.
  const [nx,ny]=p.neck;
  for(const [x,y] of p.shoulders) {
    const side=Math.max(-1,Math.min(1,(x-nx)/(4*s)));
    const outer=x+side*7*s;
    const rim=ny+3*s;
    const armpit=nx+.36*(p.hip[0]-nx)+side*13*p.torso*s;
    c.beginPath();
    c.moveTo(nx,ny+2*s);
    c.bezierCurveTo(nx+side*6*s,rim,nx+side*9*s,y-7*s,x,y-7*s);
    c.quadraticCurveTo(outer,y-6*s,outer,y+4*s);
    c.quadraticCurveTo(outer,y+8*s,armpit,ny+26*s);
    c.lineTo(nx,ny+18*s);c.closePath();
    c.fillStyle=ramp(c,x,y-7*s,armpit,ny+26*s,[kit.pants[2],kit.pants[1],kit.shade[1]]);
    c.fill();
  }
  const rot=Math.atan2(p.neck[0]-p.hip[0],p.hip[1]-p.neck[1]);
  c.save(); c.translate(...p.hip); c.rotate(rot);
  c.scale(s*p.torso, dist(p.neck,p.hip)/55);
  fill(c,ramp(c,0,2,0,12,['#17243c58','#23354d00']),'M-18 0 L-17 10 L18 10 L18 0Z');
  if(!visiting(kit) && kit!==photoStripe) line(c,'#455064a1',.61,'M-14 7 L-4 6 L-4 8 L-13 10Z M5 7 L14 6 L13 8 L5 9Z');
  const shirt=tailored(kit)
    ? 'M-17.8 1 C-19.4 -.7 -17.5 -6.3 -17.1 -9.2 Q-17.8 -20.2 -21.2 -31.2 C-26.1 -44.1 -22.1 -50.9 -15 -52.1 L-7.5 -55.1 Q0 -52.1 7.5 -55.1 L15.6 -52.2 Q23.4 -50.3 22.5 -39 Q22 -33.5 19.2 -25.3 Q15.1 -14.2 16.8 -9.5 L18.3 -3.5 Q18.8 -.5 16.9 1.2 Q.5 4.8 -17.8 1Z'
    : 'M-18 1 L-20 -3 L-17 -8 L-18 -12 Q-17 -20 -21 -30 Q-27 -47 -17 -51 L-7 -55 Q0 -51 7 -55 L16 -52 Q24 -50 22 -37 Q22 -33 19 -25 L16 -15 L18 -9 L16 -8 L19 -3 L17 .7 Q0 6 -18 1Z';
  if(tailored(kit)) {
    // Follow the scene light direction, but roll it around the shirt body:
    // a dusty light grey or pearl-white knit, not glossy plastic.
    const colors=kit===scarlet
      ? ['#93969f','#bec1c5','#e0e1df','#d1d2d1','#9e9da5']
      : kit===photoStripe
        ? ['#bbc3d9','#e1e6f2','#fffefd','#f7f8fa','#b3b8d0']
        : ['#afb9ce','#dce1e9','#fffffd','#e9edf2','#b8c2d0'];
    cloth(c,kit,ramp(c,-26*lighting.keyX,-23,23*lighting.keyX,-34,colors),shirt,'shirt');
    c.save(); c.clip(path(shirt));
    fill(c,ramp(c,0,-24,0,5,['#b2aa9b00','#79778248']),
      'M-22 -24 Q-10 -21 -2 -8 Q11 -8 22 -26 V5 H-22Z');
    // Broad garment folds narrow to a stitch and disappear into the fabric.
    fill(c,ramp(c,-22,-36,-8,-26,['#4c5a754d','#4c5a7500']),
      'M-24 -43 Q-17 -33 -8 -28 Q-14 -31 -17 -26 Q-16 -19 -10 -14 Q-20 -16 -22 -23Z');
    fill(c,ramp(c,20,-28,8,-27,['#545c7b51','#545c7b00']),
      'M22 -40 Q18 -27 12 -18 Q14 -16 13 -12 Q19 -20 22 -25Z');
    fill(c,ramp(c,3,-8,1,1,['#77778300','#77778354']),
      'M-17 -8 Q-6 -3 7 -8 Q13 -11 18 -13 L17 -7 Q12 -5 9 -4 Q3 .6 -17 1.5Z');
    line(c,'#52647d46',.55,'M-17 -42 Q-16 -36 -10 -31 M-15 -16 Q-12 -11 -8 -9 M12 -13 Q15 -17 16 -21 M-16 -5 Q-8 -2 0 -5 M3 .3 Q10 -.4 14 -2.2');
    line(c,'#fffef0a1',.57,'M-16 -47 Q-7 -51 1 -50 M-14 -15 Q-11 -11 -6 -10 M11 -8 Q14 -10 16 -14');
    c.restore();
  } else {
    cloth(c,kit,ramp(c,20*lighting.keyX,-38,-22*lighting.keyX,-10,lighting.cloth),shirt,'shirt');
  // Reflected infield diffuse follows the hem instead of washing out the face.
  fill(c,ramp(c,0,-20,0,1,[lighting.bounce+'00',lighting.bounce+'44']),
    'M-17 -20 Q0 -25 17 -20 L16 -9 L19 -3 L17 .7 Q0 6 -18 1 L-20 -3 L-17 -8Z');
  fill(c,'#27344d4f','M-22 -43 Q-21 -33 -6 -28 Q-14 -28 -16 -25 L-12 -10 L-17 -14 L-18 -24Z M-18 -9 L-5 -5 L-19 -3Z M20 -38 L17 -25 L9 -15 Q12 -26 20 -38 M11 -11 L17 -14 L17 -10 L6 -4Z');
  fill(c,'#fcf1d754','M-16 -48 Q-8 -52 8 -49 L3 -46Z M-15 -23 L-4 -11 L-11 -15Z M12 -34 L9 -6 L15 -24Z');
  line(c,'#4f55684a',.65,'M-19 -46 Q-15 -42 -17 -36 M-14 -23 Q-9 -18 -7 -14 M16 -19 L13 -13 M18 -8 L8 -3 M4 -3 Q-3 -7 -13 -5 M-15 -49 Q-14 -46 -9 -45');
  line(c,'#fff5d9a3',.56,'M-14 -16 L-6 -9 M-17 -3 Q-11 -3 -7 -4 M10 -5 Q13 -9 16 -9 M15 -49 L18 -44 M-7 -48 Q4 -46 12 -48');
  }
  if (detail) {
    // Fabric tension follows the belt-to-shoulder twist; low-frequency
    // occlusion separates the ribs from the arms without a hard CGI rim.
    c.save(); c.clip(path(shirt));
    const edge=ramp(c,-23,-21,21,-28,['#3041507b','#46546c16','#faf0d812','#46506438']);
    fill(c,edge,shirt);
    c.save(); c.transform(1,0,-.14*detail.coil,1,-2.3*detail.coil,0);
    fill(c,ramp(c,-13,-35,5,-18,['#3745500b','#52627551','#52627500']),
      'M-22 -40 Q-17 -32 -1 -25 Q-7 -25 -13 -25 Q-9 -17 6 -12 Q-6 -12 -15 -22 Q-19 -28 -22 -40Z');
    line(c,'#f1ecd86d',.57,'M-15 -35 Q-11 -29 -4 -29 M-9 -17 Q-4 -12 4 -11');
    line(c,'#5261745e',.64,'M-13 -13 Q-4 -8 4 -9 M14 -32 Q11 -25 10 -19');
    c.restore(); c.restore();
  }
  surfaceGrain(c,shirt,-24,-55,48,58,detail ? .21 : .17);
  if(delivery && (delivery.drive>.05 || delivery.brace>.05)) {
    // Cloth tension rotates through the ribs and settles into diagonal folds
    // once the lead leg takes the load; the art geometry stays clipped.
    c.save();c.clip(path(shirt));
    const tension=delivery.drive*.33+delivery.brace*.49;
    c.globalAlpha*=tension;
    fill(c,ramp(c,-13,-41,7,-22,['#36414a67','#66718132','#7c706100']),
      'M-22 -41 Q-15 -38 2 -31 Q-3 -30 9 -20 Q-4 -23 -13 -26Z');
    fill(c,ramp(c,17,-19,-5,-4,['#32364185','#77716f46','#aaa39200']),
      'M20 -28 Q13 -12 -7 -6 Q5 -7 12 -5 Q20 -11 20 -28Z');
    line(c,'#f6e4c370',.64,'M-18 -38 Q-10 -33 -4 -33 M11 -14 Q5 -9 -4 -8');
    c.restore();
  }
  const profile=visiting(kit) && 'chestYaw' in p ? Math.sin((p as PitchPose).chestYaw??0) : 0;
  if(tailored(kit)) {
    // A narrow hem frames the exposed ribbed undershirt at the neck.
    line(c,'#4e576576',.83,'M-8 -54 Q0 -50 8 -54');
    line(c,'#faf7eea0',.78,'M-8 -53.5 Q0 -48.8 8 -53.5');
  } else if(profile<=0) {
    line(c,kit.trim,2.2,'M-8 -54 Q0 -49 8 -54');
    line(c,kit.accent,.54,'M-8 -52 Q0 -48 8 -52');
  } else {
    c.save(); c.translate(-profile*9,0); c.scale(1-.59*profile,1);
    line(c,kit.trim,2.2,'M-8 -54 Q0 -49 8 -54');
    line(c,kit.accent,.54,'M-8 -52 Q0 -48 8 -52'); c.restore();
  }
  const frontYaw=photoFront && 'chestYaw' in p ? p.chestYaw??0 : 0;
  const frontPanel=pitcherJerseyProjection(frontYaw);
  const frontShift=photoFront ? frontPanel.x : 0;
  const frontWidth=photoFront ? frontPanel.width : 1;
  if(!('grip' in p) && 'chestYaw' in p && !visiting(kit)) {
    const rear=!photoFront;
    const profile=pitcherJerseyProjection(p.chestYaw??0);
    c.save();c.clip(path(shirt));
    if(rear) c.scale(-1,1);
    c.globalAlpha*=profile.side;
    fill(c,ramp(c,-19,-41,13,-33,['#33405356','#33445310','#e5c6a425']),
      'M-25 -55 H19 Q12 -42 9 -32 Q6 -19 12 2 H-25Z');
    line(c,'#313c5168',1.15,'M2 -46 Q-5 -23 0 2');
    line(c,'#e9d9bf64',.60,'M4 -46 Q-3 -23 2 2');
    c.restore();
  }
  if('grip' in p || photoFront) {
    // Roll front and back panels around the ribs, clipped to one silhouette.
    // The catcher's camera sees the chest before the stride, the number after.
    const facing=(p.shoulders[1][0]-p.shoulders[0][0])/(38*s);
    const back = photoFront ? 0 : Math.max(0,Math.min(1,.5-.5*facing));
    c.save(); c.clip(path(shirt));
    if(!photoFront) {
      c.save();
      c.globalAlpha*=1-Math.min(1,Math.abs(facing));
      c.translate(18*(2*back-1),0);
      fill(c,ramp(c,-17,-19,14,-28,['#31425300','#3646655e','#faf4ea35','#c1ccdb00']),
        'M-17 -52 H15 V5 H-17Z');
      line(c,'#23354d73',.64,'M-1 -45 Q-6 -31 -.8 -18 L0 .7');
      line(c,'#fff9e7a6',.52,'M-.2 -45 Q-5.2 -31 0 -18 L.8 .7');
      c.restore();
    }
    if(back<1) {
      c.save(); c.translate(photoFront ? frontShift : 3+back*31,-1);
      if(photoFront) c.globalAlpha*=frontPanel.opacity;
      c.transform(photoFront ? frontWidth : 1-.49*back,.12*back,0,1,0,0);
      if(tailored(kit)) {
        // The same knit continues across the lap; the top buttons catch light
        // but the rest sit under the lettering. No big coloured zipper stripe.
        fill(c,kit===photoStripe?'#d3dbee41':'#e0e4ebab','M-6.9 -54.6 Q-3.5 -49.1 .1 -46.6 L.6 -1 L3.6 -1 L3.4 -49.2 Q6.1 -51.1 7.7 -54.4 L5.8 -54.9 Q3.1 -50.6 1.8 -49.6 Q-2.5 -51.1 -4.8 -55.2Z');
        line(c,kit===photoStripe?'#5c667a44':'#5c667a54',kit===photoStripe?.47:.58,'M-7 -54 Q-4 -48 .15 -46.5 L.7 -.8 M3.45 -49.4 L3.7 -3');
        for(const y of [-46,-34,-27,-19,-11,-5]) {
          oval(c,kit===photoStripe?'#787e8a58':'#787e8a91',1.9,y+.16,.81,.7);
          oval(c,kit===photoStripe?'#fffefab1':'#fffefa',1.9,y,.52,.43);
        }
      } else {
        line(c,kit.trim,.67,'M-7 -54 L0 -47 L7 -54 M0 -47 V-2');
        for(let j=-45;j<=-8;j+=7) oval(c,'#fff7df',1,j,.77,.77);
      }
      if(visiting(kit)) {
        if(mirrored) { c.translate(-19,0); c.scale(-1,1); }
        fill(c,kit.trim,'M-15 -31 V-42 H-12 L-9.7 -37 L-7 -42 H-4 V-31 H-6.5 V-38 L-9.6 -33 L-12.4 -38 V-31Z');
      } else if(tailored(kit)) {
        frontBadge(c,kit,mirrored);
      } else {
        c.textAlign='center'; c.font='italic 900 10px Georgia,serif';
        c.save();
        if(mirrored) { c.translate(-2,0); c.scale(-1,1); }
        c.lineWidth=1.3; c.strokeStyle='#fffcf2'; c.strokeText('NISHI',-1,-25,36);
        c.fillStyle=kit.trim; c.fillText('NISHI',-1,-25,36);
        c.restore();
        line(c,kit.trim,.8,'M-15 -23 Q1 -21 14 -24');
      }
      c.restore();
    }
    if(back>0) {
      c.translate((back-1)*31,-1);
      c.transform(.53+.47*back,.1*(1-back),0,1,0,0);
      if(mirrored) c.scale(-1,1);
      const digit=numerals[jersey] ?? numerals[8];
      c.lineJoin='bevel';c.lineCap='square';
      line(c,'#f8f8f6',6.8,digit);
      line(c,kit.trim,4.35,digit);
    }
    c.restore();
  } else if(!visiting(kit)) {
    // The home pitcher shows his back. Keep the number and use the team
    // insignia on the yoke rather than drawing the front placket backwards.
    c.save();
    c.clip(path(shirt));
    const backPanel=pitcherJerseyProjection('chestYaw' in p ? p.chestYaw??0 : 0);
    c.globalAlpha*=backPanel.opacity;
    c.transform(backPanel.width,p.turn*.07,-p.turn*.08,1,backPanel.x,-1);
    if(mirrored) c.scale(-1,1);
    // The reference front crest is not printed on the back. Leave the
    // fitted back panel clear above the player's number.
    if(kit===home) {
      c.fillStyle=kit.trim; c.textAlign='center';
      c.font='900 7.5px Arial,sans-serif'; c.fillText('NISHI',0,-37);
    }
    // Squared-off sports numerals, drawn the same on all devices.
    const n='M-6 -30 L-.3 -34 L3 -34 V-11 H7 V-7 H-6 V-11 H-2 V-27 L-6 -25Z';
    line(c,kit===home?'#f3deaa':'#f8f8f6',kit===home?1.02:1.45,n); fill(c,kit.trim,n); c.restore();
  } else {
    // At profile only the hem of the front panel is visible. The left
    // sleeve, dark side seam and collar form the silhouette in the set.
    const turn=Math.sin(p.chestYaw ?? 0);
    const u=Math.cos(p.chestYaw ?? 0);
    const front=Math.max(0,u);
    const rear=Math.max(0,-u);
    c.save();c.clip(path(shirt));
    if(turn>.02) {
      c.save();c.scale(-1,1);c.globalAlpha*=turn*.87;
      fill(c,ramp(c,-18,-34,15,-20,['#31394d72','#6b667418','#e3bc9833']),
        'M-26 -50 L7 -53 Q4 -39 7 -28 L11 1 H-22Z');
      line(c,'#423f57b5',1,'M-3 -46 Q-9 -27 -4 -19 L-1 0');
      line(c,'#f8d6b78c',.7,'M-1 -46 Q-7 -28 -2 -20 L1 -1');
      c.restore();
    }
    if(rear>0) {
      c.save();c.globalAlpha*=Math.min(1,rear*3.6);
      c.translate(9,0);c.scale(.36+.8*rear,1);
      line(c,'#e1bc9391',.85,'M-8 -47 Q3 -42 13 -46 M-8 -7 Q4 -11 14 -6');
      if(mirrored) c.scale(-1,1);
      line(c,'#f4e3d4',.7,'M-4 -34 L.5 -36 H4 V-14 H9 V-10 H-5 V-14 H0 V-31 L-4 -29Z');
      fill(c,kit.trim,'M-4 -34 L.5 -36 H4 V-14 H9 V-10 H-5 V-14 H0 V-31 L-4 -29Z');
      c.restore();
    }
    c.save();c.globalAlpha*=Math.min(1,.15+front*2.4);
    c.translate(-turn*20,0); c.scale(.09+.91*front,1);
    line(c,kit.trim,1,'M-6 -53 L1 -44 L7 -54 M1 -44 L2 -2');
    for(let j=-40;j<=-5;j+=8) oval(c,'#f6dfc4',.1,j,.8,.8);
    if(mirrored) { c.translate(-19,0); c.scale(-1,1); }
    fill(c,kit.trim,'M-15 -31 L-11 -42 H-8 L-4 -31 H-7 L-7.9 -34 H-11.6 L-12.6 -31Z M-11 -36 H-8.5 L-10 -39Z');
    c.restore(); c.restore();
  }
  const belt='M-19 -.4 Q0 3 18 -1 L18 3 Q0 7 -19 3.5Z';
  if(tailored(kit)) {
    fill(c,ramp(c,1,-1,1,5,['#242939','#4b5063','#212536','#11151f']),belt);
    line(c,'#bac0cb54',.45,'M-18 .3 Q0 3.6 17.6 -.25');
    const loop=kit===striped || kit===photoStripe?'#e6e8ee':'#c2c5c8';
    line(c,loop,1.8,'M-13.9 .1 L-14.2 4.3 M12.5 0 L12.2 4.1');
    if(photoFront || 'grip' in p) {
      c.save();
      c.clip(path(belt));
      if(photoFront) {
        const yaw='hipYaw' in p ? p.hipYaw??frontYaw : frontYaw;
        c.translate(-Math.sin(yaw)*11,0);
        c.scale(.4+.6*Math.max(0,Math.cos(yaw)),1);
      } else c.translate(4+p.turn*32,0);
      const buckle='M-3.8 1.2 H2.7 Q3.4 1.2 3.4 2 V4.9 Q3.4 5.6 2.7 5.6 H-3 Q-3.8 5.6 -3.8 4.8Z';
      fill(c,'#253144',buckle); line(c,'#aeb3bd',.66,buckle);
      line(c,kit===photoStripe?'#e8e8eabd':'#e8e8ea',.42,'M-3.35 1.6 L2.85 1.6 M-1 3.35 H2.9'); c.restore();
    } else line(c,loop,1.5,'M-1.4 1.15 L-1.5 5.5');
  } else {
    fill(c,kit.trim,belt);
    line(c,'#f4e9d5',1.9,'M-12 0 L-12 4 M12 0 L12 4');
    if(visiting(kit)) line(c,'#c59b6d',.69,'M-2 1 H2.2 V4 H-2Z');
    else line(c,'#f4e9d5',1.9,'M0 1 L0 5');
  }
  c.restore();
}

function arm(c:C,top:Point,elbow:Point,wrist:Point,s:number,kit:Kit,near:boolean,batter:boolean,mirrored:boolean, layer:'all'|'upper'|'forearm'='all') {
  const uniformSleeves=tailored(kit);
  const longSleeves=batter || uniformSleeves;
  const body=longSleeves ? kit.knit : ['#67443c','#a5684c','#cf8963','#f7bc8d'];
  const cuff=mix(top,elbow,kit===photoStripe?.62:uniformSleeves?.58:.53);
  let k:number;
  if(layer!=='forearm') {
    k=bone(c,top,elbow,s,30);
    fill(c,light(c,7,k,body,21),'M-6 2 Q-7 10 -6 18 L-4.9 29 Q-5 33 0 34 Q5.4 34 5.3 30 Q7 19 7 15.8 L6 1Z');
    c.restore();
  }
  if(layer!=='upper') {
    k=bone(c,elbow,wrist,s,26);
    const forearm='M-5 0 Q-5 -4 0 -4.4 Q4.9 -4.3 5.3 0 Q7 6 4.7 14 L3.2 27 H-3.1 L-4.5 16 Q-6.3 8 -5 0Z';
    fill(c,light(c,6,k,body,10),forearm);
    c.save();c.clip(path(forearm));
    fill(c,ramp(c,-7,3,5,9,['#06182c77','#071b3112','#ffffff07','#fff2ce3a']),
      'M-7 -1 Q-1 7 6 6 L4 12 Q3 15 3 23 L-4 26Z');
    line(c,'#f5e3cd67',.36,'M-.8 -4 Q3 -4.2 4 0 M5 2 Q6 9 3.9 15');
    line(c,'#14142149',.55,'M-4 1 L-2 .6 L-.4 1.1 M-4.8 6 L-3.4 12 M-2.3 19 L-1.8 25');
    c.restore();
    if(uniformSleeves && !batter) {
      // Bare wrist beyond the knit opening. Ball and mitt anchors do not move.
      c.save(); c.clip(path(forearm));
      fill(c,light(c,5,k,skin,23),'M-5.7 21.4 Q0 23.2 5.6 20.7 V30 H-5.7Z');
      line(c,kit.knit[0],.76,'M-4.4 21.7 Q0 23 4.35 21.4');
      line(c,kit.knit[2],.44,'M-4.05 20.6 Q.3 21.85 4.3 20.4');
      c.restore();
    }
    line(c,'#141e333a',.86,'M-3.1 3 Q0 4 3 1 M-2 9 L-1.2 17');
    line(c,'#ffe5ba52',.62,'M2 6 Q4 10 1.3 20');
    if(batter) {
      fill(c,light(c,5,k,white,24),'M-4 20 Q.1 21.4 4 20 L4 26 H-4Z');
      line(c,kit.trim,.82,'M-4 21 Q.1 22.3 4 21');
    }
    c.restore();
  }
  if(layer==='forearm') return;
  k=bone(c,top,cuff,s,17,.66);
  c.scale(near?.94:.90,Math.min(1,17*s/dist(top,cuff)));
  const shell=kit===photoStripe
    ? 'M-8.9 16.6 Q-7.6 12.3 -9 8.7 C-11.8 .3 -10.5 -7.2 -5.15 -8.52 Q1.5 -10.6 6.5 -7.15 Q9.6 -5.3 8.85 5.9 L9.7 12.4 L8.7 17.1 Q-1.1 19.45 -8.9 16.6Z'
    : uniformSleeves ? 'M-8.7 16.6 Q-7.4 12.7 -9.1 9.2 C-11.7 2.2 -10 -5.4 -5.4 -7.9 Q.5 -9.8 5.8 -7.45 Q10 -5.8 8.8 5.9 L10 12.4 L8.7 17.1 Q-1 19.5 -8.7 16.6Z'
    : 'M-9 15 L-8.7 10 C-13 1 -10 -6 -5 -8 Q2 -11 7 -7 Q10 -5 9 6 L10 10 L8.2 17 Q0 20 -9 17Z';
  cloth(c,kit,light(c,10,k,near?kit.pants:kit.shade),shell,'sleeve');
  c.save(); c.clip(path(shell));
  const capLight=c.createRadialGradient(2,-5,.7,2,-5,15);
  capLight.addColorStop(0,'#fffdf033');capLight.addColorStop(.53,'#f2f6ff09');capLight.addColorStop(1,'#1128443d');
  fill(c,capLight,shell);
  line(c,'#ffffff94',.57,'M-9.2 -5.5 Q-4 -10.4 3 -8.5 M7.2 -6.6 Q10 -1 8.2 3.2');
  c.restore();
  fill(c,'#24374a3b','M-9 4 Q-6 10 5 9 L-7 12 L-8 15Z M7 7 L10 4 L8 13 L3 15Z');
  line(c,'#fff5df8f',.7,'M-6 12 Q-2 11 3 11 M-6 -4 Q-1 -8 5 -5 M-8 2 L-7 7 L-2 8');
  if (near && kit===scarlet) {
    // Embroidered gold sleeve roundel and narrow red tab.
    oval(c,'#f1e5c9',0,3.3,4.55,4.3);
    oval(c,'#d7bc78',0,3.3,3.85,3.7);
    oval(c,'#495a4b',0,3.3,2.84,2.75);
    line(c,'#d8b453',.63,'M-2.4 .7 Q-3 2.9 -2 4.85 L0 5.8 Q3.3 4.7 2.4 .8 M-1 4.55 L0 1.5 L1 4.55');
    line(c,kit.trim,.59,'M-3.9 9.1 L3.9 9.1 M-2.7 10.6 L2.9 10.6');
  } else if (near && kit===photoStripe) {
    // Small navy embroidery rides the upper sleeve, distinct from the
    // larger felt monogram on the chest; retain the plain pale sleeve hem.
    c.save(); c.clip(path(shell)); c.translate(0,3.9); c.scale(mirrored?-1:1,1);
    line(c,'#2939568f',.53,'M-4.55 -.8 Q-3.55 -2.6 -3 -1.8 Q-2.6 -.7 -4.55 -.55 Q-2.9 -1.3 -2.35 -2.65 M-2.5 -.85 Q-1.8 -.75 -1.1 -2.2 Q-.45 -2.25 -.9 -1.2 Q-.2 -.25 .5 -2 M.25 -.4 Q1.4 -1.85 1.95 -1.57 Q2.3 -1.13 1.7 -.45 Q2.5 .18 3.22 -.8 Q4.0 -1.65 4.08 .12 M-2.6 .7 Q.5 1.55 2.95 1.12');
    c.restore();
  } else if (near && kit===striped) {
    // Fine navy sleeve embroidery; the main letter belongs on the chest.
    c.save();c.clip(path(shell));c.translate(0,3.3);c.scale(mirrored?-1:1,1);
    line(c,kit.trim,.72,'M-4 1.4 L-3 -2.2 L-1.8 1 L-.75 -2 M.8 1 L2.2 .75 L2.25 -2.1 M3.3 1 L4.6 -2 M-3.85 2.9 Q0 3.75 4.05 2.75');
    c.restore();
  }
  if(uniformSleeves) {
    line(c,'#65708765',.68,'M-8.45 16.1 Q0 18.9 8.3 16.4');
    line(c,'#fbfaf1b3',.53,'M-8.5 15.1 Q0 18 8.5 15.5');
  } else {
    line(c,kit.trim,1.26,'M-9 14.5 Q0 18 8.8 14.6');
    line(c,kit.accent,.6,'M-9 16.5 Q0 19.6 8.5 16.7');
  }
  c.restore();
}

function bat(c:C,p:BatPose,s:number) {
  const n=dist(p.grip,p.tip)/s;
  c.save(); c.translate(...p.grip); c.rotate(p.bat); c.scale(s,s);
  c.save(); c.scale(n/80,1);
  fill(c,ramp(c,0,3.6,0,-3.7,['#573523','#b47844','#deb174','#fff1c4','#cd8e4b']),
    'M-1 -1.1 Q24 -.7 40 -2.5 Q48 -3.6 77 -3.6 Q80 -3.6 80 0 Q80 3.6 77 3.6 Q52 3.8 40 2.5 Q24 .7 -1 1.1Z');
  line(c,'#fcf3cf85',.42,'M38 -1.3 Q52 -2 77 -1.95 M50 -.38 Q62 -.7 72 .24');
  line(c,'#4d29184d',.28,'M14 -.55 Q31 .1 69 2.55 M49 -1.67 Q61 -2.39 77 -2.13');
  line(c,'#7246256f',.44,'M35 -1.6 Q53 -2.5 74 -2.4 M34 .4 Q65 .1 78 1.6 M57 1 Q72 2 78 2');
  line(c,'#65452d',.6,'M50 -2.9 V3 M52 -3 V3.1'); c.restore();
  fill(c,'#212a38','M-12 -2.4 H-10 L-9 -1.4 H12 V1.4 H-9 L-10 2.4 H-12Z');
  line(c,'#968772',.65,'M9 -1.5 L11 1.5 M11 -1.5 L12 1.5 M-7 -1.5 L-5 1.5');
  line(c,'#d7b98e',.85,'M-11.2 -2.15 V2.1');
  c.restore();
}

/** The cuff points back into its own arm; the padding and fingers curl
 * around the bat. Keep the two silhouettes independently readable. */
function battingWrist(c:C,center:Point,elbow:Point,s:number,kit:Kit) {
  c.save();c.translate(...center);
  c.rotate(Math.atan2(elbow[1]-center[1],elbow[0]-center[0]));c.scale(s,s);
  fill(c,ramp(c,0,-3.1,0,3.1,[kit.knit[0],kit.knit[2],kit.knit[1]]),
    'M-1 -3.1 Q4 -2.95 9.1 -3.55 L10 3.45 Q5 3.02 -1 3.1Z');
  fill(c,ramp(c,0,-3,0,3.1,['#edefe5','#b9bfc0','#7d8a9d']),
    'M-.7 -3.45 L4.6 -3.03 Q5.12 .45 4.4 3.25 L-.7 3.32Z');
  line(c,kit.trim,.72,'M3.45 -2.7 Q4.15 .5 3.4 2.96');
  c.restore();
}
function battingHand(c:C,center:Point,s:number,angle:number,kit:Kit,trail:boolean,roll:number) {
  c.save(); c.translate(...center); c.rotate(angle); c.scale(s,trail?-s:s);
  c.transform(1,0,.13-.25*roll,1-.14*Math.sin(Math.PI*roll),0,0);
  const mitt=trail
    ? 'M-3.48 3.6 Q-4.46 2.68 -4.0 -.9 L-3.76 -2.8 Q-3.34 -3.82 -2.26 -3.18 Q-1.67 -4.1 -.49 -3.47 Q.34 -4.13 1.37 -3.37 Q2.57 -3.83 3.38 -2.55 Q4.27 -.9 4.12 1.31 L3.56 2.98 Q2.1 4.05 -.72 4.17Z'
    : 'M-3.72 3.23 Q-4.32 2.13 -4.1 .53 L-3.88 -2.24 Q-3.31 -3.62 -2.36 -3.13 Q-1.75 -4.12 -.53 -3.47 Q.44 -4.21 1.40 -3.32 Q2.65 -3.81 3.52 -2.24 Q4.19 -.85 4.14 .86 L3.55 2.79 Q2.46 4.27 .36 4.28Z';
  fill(c,ramp(c,-1,-4,1,4,trail?['#fffdf1','#e4e4db','#9da9b7']:['#fffbec','#d6d9d0','#8391a0']),mitt);
  line(c,'#303542da',.53,mitt);
  fill(c,kit.trim,'M-3.1 2.93 Q.2 1.32 3.75 1.7 L3.25 2.79 Q1.27 4.02 -.7 3.73Z');
  line(c,'#626463',.49,'M-2.4 -2.84 L-2.1 -.14 M-.61 -3.13 L-.34 -.25 M1.2 -2.9 L1.46 -.27 M2.9 -2.11 L3.06 -.18');
  line(c,'#fff8e773',.74,'M-3.2 -.54 Q-.88 -1.01 2.7 -1.05');
  c.restore();
}

function mitt(c:C,p:PitchPose,s:number) {
  c.save();c.translate(...p.glove);c.rotate(p.gloveTilt);
  const face=p.gloveFace===undefined?1:.62+.38*p.gloveFace;
  const open=1-(p.delivery?.gloveClose??0);
  c.scale(s*face*(1+.12*open),s*(1-.09*open));
  const frame=2+2*(1-open);
  const from=Math.floor(frame);
  if(accessory(c,from)) {
    // Keep the leather in the hand as the web folds over. A hard atlas
    // frame change can look like a second, smaller glove popping into view.
    const f=frame-from;
    if(f>0) {
      c.globalAlpha*=f*f*(3-2*f);
      accessory(c,from+1);
    }
    c.restore();return;
  }
  fill(c,ramp(c,-9,7,8,-12,['#482525','#80442a','#bc7342','#e8a65b']),
    'M-5 11 Q-12 8 -13 -4 Q-13 -11 -10 -11 L-6 -7 L-5 -14 Q-4 -17 -1 -15 Q2 -17 4 -14 Q8 -15 8 -11 Q12 -11 12 -7 L11 1 Q8 10 3 11Z');
  fill(c,'#521f1c94','M-11 -7 L-5 -2 L-2 3 L5 3 L7 -5 L4 7 L-4 7Z');
  line(c,'#5b312a',1.1,'M-4 -12 L-4 -4 L-8 -8 M0 -14 L0 -3 M4 -13 L3 -3 M8 -10 L6 0 M-10 -8 L-7 1 L-4 5 L4 5');
  line(c,'#ffbe73',.67,'M-2 -14 L-2 -5 M1 -14 L1 -6 M5 -12 L4 -6 M9 -8 L7 0 M-11 -6 L-8 1 M-5 7 Q0 9 6 5');
  line(c,'#f0a967',.95,'M-11 -4 L-6 -6 L-7 -1 L-3 -4 M-4 -10 L-1 -12 L2 -10 L6 -11 L9 -8');
  c.restore();
}

/** Palm aligns with the forearm. Index/middle fingers visibly roll off the
 * actual ball centre, and extend naturally after the release. */
function throwingHand(c:C,p:PitchPose,s:number,held:boolean) {
  c.save(); c.translate(...p.hand);
  const forearm = Math.atan2(p.hand[1]-p.elbows[0][1],p.hand[0]-p.elbows[0][0]);
  const extend=p.delivery?.extendFingers ?? 0;
  const gather=p.delivery?.gather ?? 0;
  const snap=extend*(p.delivery?.pronation??0);
  const roll=p.delivery ? -.36*p.delivery.layback+.48*p.delivery.pronation+.56*snap : 0;
  c.rotate(forearm+Math.PI*.5+(p.leadGround===undefined?roll:-roll));
  c.scale(s,s*(1-.42*snap));
  fill(c,ramp(c,-5,2,5,-3,skin),'M-3 7 Q-6 3 -4 -2 L2 -3 L4 0 Q5 3 2.6 7Z');
  line(c,'#633828a3',.52,'M-3 4 Q.5 3 2 1 M-2 6 L2 5');
  if(held) {
    const g=c.createRadialGradient(-1.5,-1.9,.1,0,0,4);
    g.addColorStop(0,'#fffcef');g.addColorStop(.66,'#eee7ce');g.addColorStop(1,'#aab2b6');
    oval(c,g,0,0,PITCHER_HAND_BALL_RADIUS,PITCHER_HAND_BALL_RADIUS);
    line(c,'#b0322e',.46,'M-2 -3 Q0 0 -2 3 M-2.4 -1 L-1 -.4 M-2 .3 L-.9 .6 M-2 1.4 L-1.2 1.9');
  }
  // Same knuckles in the grip, at release, and during deceleration.
  // Draw the moving points directly so they never enter the static path cache.
  const relax=held ? 0 : (1-gather)*(1-extend);
  const span=1-.22*(p.delivery?.pronation??0);
  c.scale(span,1);
  c.beginPath();
  c.moveTo(-2.6,4.4);
  c.quadraticCurveTo(-4.8,2.7,-4.2-1.1*extend, .1-1.4*extend+relax);
  for(let i=0;i<4;i++) {
    const open=extend+relax;
    const x=(.62+i*1.14)*(1-open)+(-2.37+i*1.62)*open;
    const outer=Math.abs(i-1.5);
    const tip=-3.8+outer*.93-extend*(3.3-outer*.24)-relax*(1.75-outer*.53);
    c.moveTo(x,2.1+outer*.25);
    c.quadraticCurveTo(x*1.14+.1,-1.4-extend,x*(.82+.54*extend+.26*relax)-.55*relax,tip);
  }
  c.strokeStyle='#995640'; c.lineWidth=1.89;c.stroke();
  c.strokeStyle='#f2b584'; c.lineWidth=1.23;c.stroke();
  c.restore();
}
function contactShadow(c:C,point:Point,w:number,h:number,opacity:number) {
  c.save(); c.translate(...point); c.scale(w,h);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,'rgba(20,16,32,'+opacity+')');g.addColorStop(1,'#231a3300');
  c.fillStyle=g; c.fillRect(-1,-1,2,2); c.restore();
}

/** In each view the far shoe is a few centimetres higher on screen. */
function shoeGround(p:Body,i:number,s:number,ground:number) {
  if('grip' in p) return ground-s*(p.detail ? 8*i : 6*(1-i));
  if(p.leadGround!==undefined) return i ? p.leadGround : 493;
  return ground;
}

function toeLever(p:Body,i:number) {
  return i ? 15*(.95-.35*p.plant) : 'grip' in p ? 15 : 11;
}
/** A low-angle shadow follows the actual skeleton, including the airborne heel
 * and bat. Keep the shadow separate from contact occlusion at the cleats. */
function castShadow(c:C, p:Body, s:number, ground:number, direction:number) {
  const hitter='grip' in p;
  const elevation=.37;
  const project=([x,y]:Point,floor=ground):Point=>[
    x+direction*.49*(y-floor),(floor+.12*(floor-y))/elevation,
  ];
  // One silhouette with one opacity. Overlapping arms and legs used to
  // leave dark doubled edges that flickered as the joints crossed.
  c.save();c.scale(1,elevation);c.beginPath();
  const segment=(a:Point,b:Point,r:number,q=r)=>{
    const size=dist(a,b);
    if(size<.01) return;
    const x=(b[1]-a[1])*s/size,y=(a[0]-b[0])*s/size;
    c.moveTo(a[0]+x*r,a[1]+y*r);
    c.lineTo(b[0]+x*q,b[1]+y*q);
    c.lineTo(b[0]-x*q,b[1]-y*q);
    c.lineTo(a[0]-x*r,a[1]-y*r);
    c.closePath();
    c.moveTo(b[0]+q*s,b[1]); c.arc(...b,q*s,0,Math.PI*2);
  };
  const hip=project(p.hip),neck=project(p.neck);
  for (const i of [0,1] as const) {
    const floor=shoeGround(p,i,s,ground);
    const foot=project(p.feet[i],floor);
    const knee=project(p.knees[i],.63*floor+.37*ground);
    segment(hip,knee,11,8);segment(knee,foot,7,4.4);
    const toeLength=toeLever(p,i)*s*(hitter && !p.detail ? -1 : 1);
    const toe=project(add(p.feet[i],toeLength*Math.cos(p.toes[i]),
      2*s+toeLength*Math.sin(p.toes[i])),floor);
    segment(foot,toe,4,3);
    const elbow=project(p.elbows[i]);
    segment(project(p.shoulders[i]),elbow,8,5);
    segment(elbow,project(hitter?p.grip:i===0?p.hand:p.glove),5,4);
  }
  segment(hip,neck,16,18);
  segment(neck,project(p.head),7,11);
  if(hitter) segment(project(p.grip),project(p.tip),1,3);
  c.fillStyle=ramp(c,p.hip[0],ground/elevation,p.hip[0]-s*90*direction,(ground+22*s)/elevation,['#0a162c31','#0e1a3010']);
  c.fill();c.restore();
}
function lowerBody(c:C,p:Body,s:number,kit:Kit,dir:number,lighting:Light,ground?:number,side=0) {
  if(ground!==undefined) {
    // Broad penumbra lies away from the key; the tighter cleat contacts below
    // remain tied to the landing feet and are not projected on the actor.
    c.save();
    c.translate(p.hip[0]-lighting.keyX*29*s,ground+4*s);
    c.rotate(-lighting.keyX*.10);
    contactShadow(c,[0,0],64*s,8*s,.32);
    c.restore();
    for(const [i,[x,y]] of p.feet.entries()) {
      const floor=shoeGround(p,i,s,ground);
      const lever=toeLever(p,i);
      const lift=Math.max(0,(floor-y)/s-lever*dir*Math.sin(p.toes[i])-5);
      const pivot=Math.abs(Math.sin(p.toes[i]));
      const toe=dir*(4+pivot*(lever-4))*Math.cos(p.toes[i]);
      if(lift<22) contactShadow(c,[x+s*toe,floor],(20-9*pivot)*s,3.6*s,.56-lift*.025);
    }
  }
  c.save(); c.translate(...p.hip); c.scale(s*(1-.42*Math.abs(side)),s);
  cloth(c,kit,ramp(c,-18,11,14,3,kit.pants),'M-18 -3 Q-21 10 -13 17 Q-1 21 13 16 Q19 9 18 -2Z','seat');
  c.restore();
  if ('detail' in p && p.detail) {
    // The supported leg has a tighter contact and the airborne cleat sheds it.
    for (const i of [0,1] as const) {
      const angle=p.toes[i], x=p.feet[i][0]+15*Math.cos(angle), y=p.feet[i][1]+15*Math.sin(angle);
      const floor=i===0?-3:-11;
      const weight=i===0?1-.65*p.detail.brace:.58+.42*p.detail.brace;
      if(Math.abs(y-floor)<3) contactShadow(c,[x,floor+2],6,1.7,.33*weight);
    }
  }
  // The pivot leg is nearest to the camera behind the pitcher and the
  // stride leg is nearest to the batter. Do not reverse them at knee lift.
  const near = ('grip' in p ? dir===1 : p.leadGround!==undefined) ? 0 : 1;
  leg(c,p,near?0:1,s,dir,kit,side); leg(c,p,near,s,dir,kit,side);
}
/** Integrate a short exposure from the previous shaft to this one. The
 * edge at the current position stays sharp. No screen-space path history. */
function barrelSweep(c:C,p:BatPose,s:number) {
  const from=p.shutter;
  if(!from) return;
  const travel=dist(from.tip,p.tip)/s;
  if(travel<3) return;
  const a=mix(from.grip,from.tip,.22), b=mix(p.grip,p.tip,.22);
  c.save();
  c.globalAlpha*=Math.min(1,(travel-3)/13);
  c.fillStyle=ramp(c,...from.tip,...p.tip,['#f8db9b00','#ffe3a310','#ffdaa33b']);
  c.beginPath();c.moveTo(...a);c.lineTo(...from.tip);c.lineTo(...p.tip);c.lineTo(...b);
  c.closePath();c.fill();c.restore();
}

export function paintBatter(c:C,p:BatPose,opponent=false,uniform:UniformId='classic',mirrored=false,jersey=8,reducedMotion=false) {
  const s=opponent?1.14:1, kit=opponent?visitors(uniform):kits[uniform], dir=opponent?-1:1;
  c.save(); c.lineJoin=c.lineCap='round';
  const lighting=opponent?BALLPARK_LIGHT.pitching:BALLPARK_LIGHT.batting;
  castShadow(c,p,s,opponent?278:0,lighting.keyX*(mirrored?-1:1));
  lowerBody(c,p,s,kit,dir,lighting,opponent?278:0);
  const {trail,lead}=battingGripPoints(p.grip,p.bat,s);
  const hands=[trail,lead] as const;
  const near=opponent?1:0, far=opponent?0:1;
  const limb=(i:0|1,layer:'upper'|'forearm')=>
    arm(c,p.shoulders[i],p.elbows[i],hands[i],s,kit,i===near,true,mirrored,layer);
  const swing=()=>{
    if(!reducedMotion) barrelSweep(c,p,s);
    bat(c,p,s);
    for(const i of [far,near]) battingWrist(c,hands[i],p.elbows[i],s,kit);
    for(const i of [far,near]) battingHand(c,hands[i],s,p.bat,kit,i===0,p.depth.roll);
  };

  // The lead elbow clears the chest before the wrists roll over. From
  // behind the plate its forearm must already pass under the near sleeve
  // at contact, even while the bat remains in front of the silhouette.
  const behind=!opponent && p.depth.grip>0 && p.depth.roll>.035;
  const farSide=behind || (!opponent && p.depth.grip>0 && p.depth.elbows[1]>.85*p.depth.shoulder);
  limb(far,'upper');
  if(farSide) limb(far,'forearm');
  if(behind) {
    limb(near,'forearm');
    swing();
  }
  torso(c,p,s,kit,lighting,mirrored,false,jersey);
  if(!farSide) limb(far,'forearm');
  limb(near,'upper');
  portrait(c,p,s,kit,dir,mirrored);
  if(!behind) {
    limb(near,'forearm');
    swing();
  }
  c.restore();
}
/** These two views look down the same pitching lane from opposite ends.
 * The rear camera must see the fitted cap's back seams and nape, not a
 * batter's profile. The bill only peeks out on the plate side of the head. */
function pitchPortrait(c:C,p:PitchPose,s:number,kit:Kit,close:boolean,mirrored=false) {
  const faceTone=['#714d48','#a67560','#c99476','#dbb18e'];
  const key=(close?BALLPARK_LIGHT.pitching:BALLPARK_LIGHT.batting).keyX*(mirrored?-1:1);
  const k=bone(c,add(p.neck,0,6*s),add(p.head,-s,4*s),s,20);
  fill(c,light(c,9,k,faceTone),'M-7 2 Q-5 9 -7 22 L6 22 Q5 7 7 2 Q0 0 -7 2 Z');
  fill(c,ramp(c,0,18,0,6,['#5535449c','#66424c45','#76676800']),
    'M-7 22 L6 22 L6 11 Q0 8 -7 11Z');
  line(c,'#e4b69b5e',.49,close?'M-3 5 Q-1 9 1 13':'M4 5 Q1 9 -.2 14');
  c.restore();
  c.save(); c.translate(...p.neck);
  c.rotate(Math.atan2(p.neck[0]-p.hip[0],p.hip[1]-p.neck[1])); c.scale(s,s);
  neckline(c,kit);
  c.restore();
  c.save(); c.translate(...p.head); c.rotate(p.headTilt); c.scale(s,s);
  const yaw = Math.max(-.84, Math.min(.84,p.headYaw ?? 0));
  const side = Math.sin(yaw), width = .77 + .23 * Math.cos(yaw);
  const surface = (angle:number,radius:number) => Math.sin(yaw+angle)*radius;
  if(close) {
    const brim = surface(.48,13);
    const seam = surface(0,9);
    const band = surface(0,8);
    const bill = kit===scarlet?'#172339':kit.trim;
    paintPitcherNape(c,yaw,key);
    c.save(); c.scale(width,1);
    const crown='M-11.8 .1 C-13 -8 -8 -13.2 -.5 -13.5 Q10 -14 11.6 -4 L11.9 -1.6 Q4 1 -3 1.2 L-10 .9Z';
    c.beginPath(); c.ellipse(brim,-4.4,7+Math.abs(side)*3,1.8,.06+side*.08,0,2*Math.PI);
    c.fillStyle=bill; c.fill();
    fill(c,ramp(c,4+side*6,-14,-1,1,kit.cap),crown);
    c.save();c.clip(path(crown));
    c.beginPath();
    c.moveTo(-10,-7); c.quadraticCurveTo(seam-6,-12,seam,-13.6);
    c.quadraticCurveTo(seam+4,-10,seam+4,-.3);
    c.moveTo(seam,-13.6); c.quadraticCurveTo(seam-2,-8,seam-2.2,1.1);
    c.lineWidth=.52; c.strokeStyle='#a9c7db68'; c.stroke();
    oval(c,kit.trim,seam,-13.3,1.4,.72);
    oval(c,'#141d2b',surface(-.65,9),-6.45,.55,.58);
    oval(c,'#141d2b',surface(.65,9),-6.45,.55,.58);
    c.save(); c.translate(band,0); c.scale(1-.22*Math.abs(side),1);
    if(tailored(kit)) {
      // These field caps are fitted. The back is a stitched panel, not
      // the opening and silver slide of an adjustable street cap.
      fill(c,kit.cap[2],'M-4 .71 Q0 -1.6 4 .41 Q0 2.3 -4 .71Z');
      line(c,'#c8c4b864',.34,'M-3.1 .75 Q0 .9 3.1 .61');
    } else {
      fill(c,'#24202a','M-4 .5 C-4 -3.8 4 -3.8 4 .5Z');
      line(c,kit.cap[1],1.3,'M-4 .48 H4');
      line(c,'#c5c6bd',.55,'M.1 -.4 H1.5 V1 H.1Z');
    }
    c.restore(); c.restore(); c.restore();
  } else {
    paintPitcherFaceFront(c,yaw,key,p.delivery?.brace??0);
    const frontCrown='M-11.5 -3.4 C-12.25 -11 -7.45 -14.3 -.7 -14.55 Q10 -14.1 11.77 -4.55 L11.5 -3.45 Q2.8 -2.85 -3.5 -3.2Z';
    fill(c,ramp(c,key*6.3,-14.6,-key*4,-2.4,kit.cap),frontCrown);
    const fabric=c.createRadialGradient(key*5,-12,.5,key*5,-12,11.8);
    fabric.addColorStop(0,'#bacfdf35');fabric.addColorStop(1,'#889eae00');
    fill(c,fabric,frontCrown);
    c.save();c.clip(path(frontCrown));
    c.translate(surface(0,7.9),0);c.scale(width,1);
    line(c,'#c3cbd35f',.48,'M-7.2 -11.42 Q-2.9 -14.4 -.25 -14.28 Q4.8 -12.7 6.32 -4.13 M-.25 -14.28 Q-4.5 -10.7 -4.2 -4.1');
    if(kit===photoStripe) photoBadge(c,0,-8.65,.42,.47,'#fffefa',mirrored);
    else fill(c,'#f4efe0','M-2 -9.8 H2.3 V-8 H.72 V-5.8 H-.73 V-8 H-2Z');
    c.restore();
    c.save();c.translate(side*5,-3.5);c.rotate(side*.10);
    const visor='M-11.55 .05 Q-5 -2.46 5.1 -2.05 Q10.86 -1.92 12.32 -.65 Q12.6 .33 10.47 1.07 Q1.38 2.31 -9.9 1.4 Q-12.05 1.19 -11.55 .05Z';
    fill(c,ramp(c,0,-2.4,0,2,[kit.cap[1],kit.trim,kit.cap[3]]),visor);
    line(c,'#ccdce15e',.43,'M-9.86 .11 Q-3 -1.79 4.55 -1.39 Q9.95 -1.23 11 -.69');
    line(c,'#24233170',.49,'M-9.85 1.19 Q-.34 2.02 8.72 1.21');
    c.restore();
  }
  c.restore();
}

export function paintPitcher(c:C,p:PitchPose,held:boolean,close=false,uniform:UniformId='classic',mirrored=false) {
  const photoFront=!close && uniform==='classic-pinstripe';
  const s=close?PITCHER_ART_SCALE:1,kit=photoFront?photoStripe:close?kits[uniform]:visitors(uniform);
  c.save(); c.lineJoin=c.lineCap='round';
  const lighting = close?BALLPARK_LIGHT.pitching:BALLPARK_LIGHT.batting;
  const depth=p.armDepth??1;
  const closed=Math.sin(p.hipYaw ?? 0);
  const shirtWidth=1-.32*(1-Math.max(0,Math.cos(p.chestYaw??0)));
  const shirtPose={...p,torso:p.torso*shirtWidth};
  const folding=close && (p.delivery?.pronation??0)>.48;
  const throwingLimb=(layer:'all'|'upper'|'forearm')=>
    arm(c,p.shoulders[0],p.elbows[0],p.hand,s,kit,true,false,mirrored,layer);
  const throwArm=()=>{
    // As viewed from behind, the fingers fold beyond the sleeve, never
    // across its visible surface. Change order while the arm is extended.
    throwingLimb(folding ? 'forearm' : 'all');
    throwingHand(c,p,s,held);
    if(folding) throwingLimb('upper');
  };
  const gloveArm=()=>{
    arm(c,p.shoulders[1],p.elbows[1],p.glove,s,kit,!close,false,mirrored);
    mitt(c,p,s);
  };
  castShadow(c,p,s,close ? 491-32*(p.delivery?.brace??0) : 0,lighting.keyX*(mirrored?-1:1));
  if(close) gloveArm();
  if(depth<1) throwArm();
  if(close) {
    const planted=p.delivery?.brace??0,trailLoad=p.delivery?.trailLoad??1;
    // Separate the body cast from the cleat contacts. Contact pressure
    // transfers to the forward cleat; the airborne trail shoe loses it.
    contactShadow(c,[p.hip[0]-15,485-23*planted],96,12,.27);
    for(const i of [0,1] as const) {
      const ground=i ? p.leadGround??445 : 493;
      const toe=p.toes[i], tipX=p.feet[i][0]+12*s*Math.cos(toe);
      const clearance=Math.max(0,ground-p.feet[i][1]-Math.sin(toe)*11*s-7);
      const pressure=i ? .46+.46*planted : .37+.56*trailLoad;
      if(clearance<34) contactShadow(c,[tipX-3,ground],21+clearance*.29,5+clearance*.11,pressure*(1-clearance/34));
    }
  }
  lowerBody(c,p,s,kit,1,lighting,close?undefined:0,closed);
  torso(c,shirtPose,s,kit,lighting,mirrored,photoFront);
  pitchPortrait(c,p,s,kit,close,mirrored);
  if(depth>0) {
    // Roll the near sleeve around the outside of the shoulder instead of
    // drawing the whole forearm over the back when it crosses the body.
    c.save();
    if(depth<1) {
      c.beginPath();
      const band = 30*s, sweep = (1-depth)*band*(close?1.24:1.6);
      const sideY=p.neck[1]-s*68, endY=p.hip[1]+s*65;
      if(close) {
        // The sleeve remains visible on the outside of the shoulder as
        // the forearm passes in front of the belt on the far side.
        const shoulderEdge=p.neck[0]-band+sweep;
        const beltEdge=p.hip[0]-band+sweep+13*s*(1-depth);
        c.moveTo(shoulderEdge,sideY);
        c.lineTo(p.neck[0]+s*94,sideY);
        c.lineTo(p.hip[0]+s*94,endY);
        c.lineTo(beltEdge,endY);
        c.lineTo(beltEdge,p.hip[1]);
        c.lineTo(shoulderEdge,p.shoulders[0][1]-4*s);
      } else {
        // Viewed from home, the right arm is on the left of the screen.
        c.moveTo(p.neck[0]-s*115,sideY);
        c.lineTo(p.neck[0]+band-sweep,sideY);
        c.lineTo(p.hip[0]+band-sweep,endY);
        c.lineTo(p.hip[0]-s*115,endY);
      }
      c.closePath();
      c.clip();
    }
    throwArm();
    c.restore();
  }
  if(!close) gloveArm();
  else if(p.delivery && p.delivery.gather>0) {
    // The glove slips behind the throwing arm when the hands separate.
    // Keep the leather opaque on either side of that moving edge.
    c.save();
    if(p.delivery.gather<1) {
      const edge=p.glove[0]+(1-2*p.delivery.gather)*19*s;
      c.beginPath();
      c.ellipse(edge+48*s,p.glove[1],48*s,42*s,-.12,0,Math.PI*2);
      c.clip();
    }
    mitt(c,p,s);
    c.restore();
  }
  c.restore();
}
