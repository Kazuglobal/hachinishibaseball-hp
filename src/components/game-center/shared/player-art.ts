import type { BatPose, PitchPose, Point } from './player-motion';

/**
 * Bespoke game art, built on projected anatomical landmarks rather than fixed
 * sprites. Local dimensions are cm. Use only static path data in the cache;
 * free-form animation coordinates are transformed with the canvas instead.
 */
type C = CanvasRenderingContext2D;
type Ink = string | CanvasGradient;
type Body = PitchPose | BatPose;
type Kit = typeof home;

const home = {
  trim: '#172d48', knit: ['#08172b','#1e3551','#405773','#233b53'],
  cap: ['#738ca5','#243f60','#10243d','#09182c'], accent: '#efba61',
};
const away = {
  trim: '#782735', knit: ['#321e2a','#6f2437','#a34949','#682836'],
  cap: ['#c66b52','#a3393d','#661f30','#371e2b'], accent: '#f3c6a3',
};
const white = ['#586677','#a5b0b7','#e6e6d9','#fff1d3'];
const shade = ['#364859','#6a7a89','#b5bfc6','#e2dfc9'];
const skin = ['#6e3d37','#ae6347','#df9366','#ffd49c'];
const cache = new Map<string, Path2D>();
function path(d: string) {
  let p = cache.get(d);
  if (!p) { p = new Path2D(d); cache.set(d, p); }
  return p;
}
function fill(c:C, color:Ink, d:string) { c.fillStyle = color; c.fill(path(d)); }
function line(c:C, color:Ink, w:number, d:string) {
  c.strokeStyle = color; c.lineWidth = w; c.stroke(path(d));
}
function oval(c:C, color:Ink, x:number, y:number, a:number, b:number, angle=0) {
  c.beginPath(); c.ellipse(x,y,a,b,angle,0,2*Math.PI); c.fillStyle=color; c.fill();
}
function ramp(c:C, x0:number,y0:number,x1:number,y1:number,colors:string[]) {
  const g=c.createLinearGradient(x0,y0,x1,y1);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g;
}
const add = ([x,y]:Point,dx:number,dy:number):Point => [x+dx,y+dy];
const mix = ([x,y]:Point,[a,b]:Point,f:number):Point => [x+(a-x)*f,y+(b-y)*f];
const dist = (a:Point,b:Point) => Math.hypot(b[0]-a[0], b[1]-a[1]);

/** Orient the local Y axis down a bone. X widths preserve volume when bent. */
function bone(c:C,a:Point,b:Point,s:number,length:number) {
  const dx=b[0]-a[0], dy=b[1]-a[1];
  c.save(); c.translate(...a); c.rotate(Math.atan2(-dx,dy));
  c.scale(s, Math.max(s*length*.12,Math.hypot(dx,dy))/length);
  // A continuous key direction, no flipping highlights as the arm arcs.
  return (dy*.9+dx*.44)/(Math.hypot(dx,dy)||1);
}
function light(c:C,w:number,k:number,palette:string[],mid=7) {
  // Centre light on the muscle belly instead of the joint. Nearly horizontal
  // limbs also pick up the sky, rather than becoming a flat shadow.
  const y = w*(1.25-Math.abs(k));
  return ramp(c,-w*k,mid+y,w*k,mid-y,palette);
}

/** Back-of-helmet, jaw and neck overlap, even when the gaze leads the shoulders. */
function portrait(c:C,p:Body,s:number,kit:Kit,helmet:boolean,dir:number) {
  const back = !helmet && kit===home;
  const chin = add(p.head,-2*s*dir,5*s);
  const k=bone(c,add(p.neck,0,7*s),chin,s,20);
  fill(c,light(c,9,k,skin),'M-7 2 Q-5 9 -7 22 L6 22 Q5 7 7 2 Q0 0 -7 2 Z');
  fill(c,'#52263566','M-7 22 L6 22 L6 11 Q0 6 -7 12Z');
  c.restore();
  c.save(); c.translate(...p.neck);
  c.rotate(Math.atan2(p.neck[0]-p.hip[0],p.hip[1]-p.neck[1])); c.scale(s,s);
  fill(c,kit.trim,'M-8.5 -1 Q0 3.5 8.5 -1 L8 3 Q0 7 -8 3Z');
  line(c,kit.accent,.55,'M-8.1 1.5 Q0 5.6 8.1 1.5');
  c.restore();
  c.save(); c.translate(...p.head); c.rotate(p.headTilt); c.scale(s*dir,s);
  // Profile: brow, nose, philtrum, lips, chin and mandible, not a round icon.
  fill(c,ramp(c,-9,7,12,-2,skin),
    'M-10 6 Q-14 -2 -9 -10 Q0 -16 9 -9 L10.7 -4 L10.5 -.4 Q10 .5 11 1.4 L13.3 4 Q13.6 5 11 5.3 L11.3 6.6 L10.9 7.1 L11.2 8 L10.3 8.8 Q11 11.5 9 12 L6.8 12.2 Q3 11 -1 8.7 L-6 8.6Z');
  fill(c,'#68382f75','M-5 -5 Q4 -9 11 -5 L10.7 1 L6 .3 L3 5 L-1 4 L1 9 L-4 8Z');
  fill(c,'#ffcc914f','M3 3 L9 1.3 L8 5 L5 7Z');
  line(c,'#fbc791',.56,'M10.8 2 L12.7 4 M8.4 8 Q10 8.3 10.7 8');
  line(c,'#6b3931',.63,'M10 5 L11.7 4.9 M7.8 7 Q9.2 6.6 11 7 M8 9 L9.5 9.1');
  if(!back) {
    fill(c,'#fff4dd','M5.6 .1 Q7.1 -.8 9.3 .25 Q7.9 1.7 5.6 .1Z');
    oval(c,'#201a23',8,.29,.88,.95);
    oval(c,'#fff9de',8.36,-.02,.25,.25);
    line(c,'#261c24',.64,'M5.2 .2 Q6.9 -.8 9.45 .1');
    line(c,'#34211f',.98,'M4.2 -2 Q6.5 -2.8 9.3 -1.35');
    line(c,'#914c35',.37,'M6 1.4 L8.8 1.8 M8.9 1.9 L9.1 3.7');
    fill(c,'#34262a','M-11 -6 Q-13 1 -9 7 L-7.8 6 L-7.4 8 L-5.5 6 L-5 8 L-3.5 5 L1 4 L2 -1 L6 -5Z');
  } else {
    fill(c,ramp(c,-9,9,6,-2,['#1c1c26','#382830','#211f28']),
      'M-11 -6 Q-13 0 -9 6.5 L-8 5.5 L-7 7.5 L-6 6.8 L-5.3 8 L-3 7.1 L-2.4 8.1 Q1 6.9 2 7.2 L4 5.3 L6 5 L8 -1 L9 -6Z');
    line(c,'#bc766451',.53,'M-9 0 L-8 4 M-7 2 L-6 5 M-4 3 L-3.7 6 M0 3 L0 5');
    line(c,'#412a29',.8,'M8.1 -1.5 L10.2 -1');
    fill(c,'#f2dec2','M8.3 .2 L10.1 .15 L9.4 1.1Z');
    oval(c,'#211a24',9.55,.42,.52,.64);
  }
  c.save();c.translate(back?5:0,2);
  fill(c,ramp(c,-2,4,2,-3,skin),'M2 -2 Q.8 -4.6 -1 -3 Q-3 -2 -1.7 1 Q-1 4 .5 3 Q2 3 2 -2');
  line(c,'#783f36',.56,'M-1 -1 Q.5 -3 1 -1 L-.1 .5 L.4 1.7'); c.restore();
  // Shadow cast from the bill, and the narrow warm reflected edge on the brim.
  fill(c,'#25192956','M-8 -5 H12 L10 0 L4 -1 L-2 1Z');
  if(helmet) {
    fill(c,ramp(c,-3,-16,-8,7,kit.cap),
      'M-12 2 C-17 -7 -12 -15 -4 -16 Q5 -18 11 -12 Q14 -9 13 -5 L9 -4 L6 -4 Q3 -4 3.1 2 Q4 9 -1 9.4 Q-5 9 -6 4.1Z');
    fill(c,'#a1c2d444','M-12 -6 Q-10 -15 -.2 -15 Q8 -15 10 -10 Q2 -13 -1 -9 L-3 -7Z');
    line(c,'#fff0c2d9',.65,'M-11 -10 Q-8 -14 -1 -14.6 M5 -14 L8 -12.5');
    line(c,'#021428aa',1.2,'M-9 -7 L-6 -7 M-8 -4.6 L-5 -4.6 M-7 -2.4 L-5 -2.5');
    oval(c,'#9bb6cf55',-1,3.4,2.33,2.9,.16); oval(c,'#081423',-1,3.1,1.63,2.3,.16);
    line(c,kit.trim,.8,'M-1 9 Q1.7 11.4 6.4 12.1');
  } else {
    fill(c,ramp(c,0,-13,0,-1,kit.cap),
      'M-12 -1 Q-13 -9 -7 -12 Q-2 -15 5 -13 Q11 -12 12 -5 Q8 -5 4 -3 L-3 -1Z');
    line(c,'#b7ccde77',.46,'M-10 -9 Q-7 -12 -1 -13 M-1 -13 Q4 -11 5 -4 M-1 -13 Q-4 -8 -3 -2 M5 -13 Q9 -10 10 -5');
    line(c,'#12233999',.8,'M-11 -2 Q-4 -2 5 -4');
    fill(c,'#111c2d','M-8 -1 Q-6 -5 -2 -2 L-2 -1Z');
    oval(c,kit.trim,-.5,-13.25,1.6,.75);
    oval(c,'#181e26',-.7,-7.7,.63,.56);
  }
  fill(c,kit.trim,'M5 -5.8 Q11 -7 18 -4 Q19 -2 16 -2.4 L7 -3.3Z');
  line(c,kit.accent,.66,'M7 -5.5 Q13 -5.7 17.8 -3.7');
  c.restore();
}

/** Continuous hip, thigh-to-knee tuck and stirrup. Place the cleat on
 * the projected sole, not the ankle, to keep heel lift driven by the toe. */
function leg(c:C,p:Body,i:0|1,s:number,dir:number,kit:Kit) {
  const hip=add(p.hip,(i?8:-8)*s*dir,3*s), knee=p.knees[i], foot=p.feet[i];
  const fabric=i?white:shade;
  let k=bone(c,knee,foot,s,42);
  fill(c,light(c,6,k,kit.knit,18),'M-6 4 Q-7 15 -5 23 L-3.5 39 L4 39 Q2.6 33 5.7 21 Q8.1 14 6.8 4Z');
  line(c,kit.accent,1.3,'M-6.2 12 Q0 14 6.5 12 M-6.1 15 Q0 17 6.4 15');
  line(c,'#ffffff47',.51,'M4.7 18 Q3.2 23 3.3 28 M-2 36 Q.1 35 3.4 36');
  fill(c,light(c,8,k,fabric,3),'M-8 0 Q-8 4 -7.1 8.5 Q0 12 7.3 8.6 L8 0 Q1 -9 -8 0Z');
  line(c,'#475064',.74,'M-7.1 8.5 Q0 11.3 7 8.4');
  fill(c,'#3b3e5244','M-8 3 L5 7.5 L-7 5.4Z');
  c.restore();
  k=bone(c,hip,knee,s,41);
  fill(c, light(c,12,k,fabric,21),
    'M-7 -3 Q-13 -3 -12 10 L-12.6 14 L-10.1 26 L-10.6 28 L-9.5 31 L-9.7 36 Q-9 45 0 45.4 Q10 45 9 36 L9.9 31 L9.4 26 Q12.9 18 12.1 6 Q11 -4 4 -4Z');
  fill(c,'#26324437','M-11 15 Q-6 9 5 10 Q-6 12 -8 16 L-7 23Z M10 24 L7.6 34 L.1 36 L6 32Z M-9.8 27 Q-4 31 3 34 L-8 31Z');
  c.save(); c.scale((i?-1:1)*dir,1);
  line(c,kit.trim,.71,'M-8 -1 Q-10 9 -8.6 13 L-6.2 27 L-7.4 31 L-7.2 37');
  c.restore();
  line(c,'#fff5dd94',.51,'M-6 29 L2 33 M-7 32 Q-3 35 .2 35 M8 17 L8.3 23 M-8.7 10 Q-6 8 1 9');
  line(c,'#393e565e',.71,'M-8 36 Q-1 39 4 37 M3 25 Q5 24 9 21 M-4 5 L-8.6 8');
  c.restore();
  c.save(); c.translate(...foot); c.rotate(p.toes[i]); c.scale(dir*s,s);
  fill(c,ramp(c,0,-9,0,3,['#485662','#182737','#0b1420']),
    'M-7 1 Q-8 -4 -6 -9 L0 -8 L4 -10 Q9 -5 13 -4.2 Q20 -3 18 1.2 Q12 3 1 1.9 L-6 2Z');
  fill(c,'#19202b','M-7 1.5 Q0 1.6 7 1.5 L18 .3 L17 2.1 L7 3.2 L-7 2.7Z');
  line(c,'#c7c6b7',.76,'M-6 1.5 Q8 2 18 .5 M2 -7 L6 -7.4 M3 -5.5 L8 -5.9 M5 -4 L9 -4.6');
  line(c,'#708598',1.1,'M-3 -5 L.8 -2 L4 -4.2 M11 -3 L15 -2');
  line(c,'#0b1825',1.48,'M-4 2 L-4 3.4 M.3 2 L.3 3.5 M10 2 L10 3.6 M15 2 L15 3.3');
  c.restore();
}

/** Shirt follows the hip-to-neck axis. The raised shoulder and sleeve
 * follow their own contact points rather than rotating the whole shirt. */
function torso(c:C,p:Body,s:number,kit:Kit) {
  const rot=Math.atan2(p.neck[0]-p.hip[0],p.hip[1]-p.neck[1]);
  c.save(); c.translate(...p.hip); c.rotate(rot);
  c.scale(s*p.torso, dist(p.neck,p.hip)/55);
  fill(c,ramp(c,0,2,0,12,['#17243c58','#23354d00']),'M-18 0 L-17 10 L18 10 L18 0Z');
  if(kit===home) line(c,'#455064a1',.61,'M-14 7 L-4 6 L-4 8 L-13 10Z M5 7 L14 6 L13 8 L5 9Z');
  fill(c,ramp(c,-23,-8,18,-37,['#536580','#8695a5','#c3cbd0','#f3f0e3','#fff2cf']),
    'M-18 1 L-20 -3 L-17 -8 L-18 -12 Q-17 -20 -21 -30 Q-27 -47 -17 -51 L-7 -55 Q0 -51 7 -55 L16 -52 Q24 -50 22 -37 Q22 -33 19 -25 L16 -15 L18 -9 L16 -8 L19 -3 L17 .7 Q0 6 -18 1Z');
  fill(c,'#27344d4f','M-22 -43 Q-21 -33 -6 -28 Q-14 -28 -16 -25 L-12 -10 L-17 -14 L-18 -24Z M-18 -9 L-5 -5 L-19 -3Z M20 -38 L17 -25 L9 -15 Q12 -26 20 -38 M11 -11 L17 -14 L17 -10 L6 -4Z');
  fill(c,'#fcf1d754','M-16 -48 Q-8 -52 8 -49 L3 -46Z M-15 -23 L-4 -11 L-11 -15Z M12 -34 L9 -6 L15 -24Z');
  line(c,'#4f55684a',.65,'M-19 -46 Q-15 -42 -17 -36 M-14 -23 Q-9 -18 -7 -14 M16 -19 L13 -13 M18 -8 L8 -3 M4 -3 Q-3 -7 -13 -5 M-15 -49 Q-14 -46 -9 -45');
  line(c,'#fff5d9a3',.56,'M-14 -16 L-6 -9 M-17 -3 Q-11 -3 -7 -4 M10 -5 Q13 -9 16 -9 M15 -49 L18 -44 M-7 -48 Q4 -46 12 -48');
  line(c,kit.trim,2.2,'M-8 -54 Q0 -49 8 -54');
  line(c,kit.accent,.54,'M-8 -52 Q0 -48 8 -52');
  if(kit===home) {
    c.save(); c.transform(1-Math.abs(p.turn)*.21,p.turn*.10,-p.turn*.11,1,-p.turn*7,-1);
    c.fillStyle=kit.trim; c.textAlign='center'; c.font='900 7.5px Arial,sans-serif'; c.fillText('NISHI',0,-37);
    // Squared-off sports numerals, drawn the same on all devices.
    const n='grip' in p
      ? 'M-5 -34 H5 L8 -31 V-24 L5 -21 L8 -18 V-10 L5 -7 H-5 L-8 -10 V-18 L-5 -21 L-8 -24 V-31Z M-3 -30 V-23 H3 V-30Z M-3 -19 V-11 H3 V-19Z'
      : 'M-6 -30 L-.3 -34 L3 -34 V-11 H7 V-7 H-6 V-11 H-2 V-27 L-6 -25Z';
    line(c,'#f3deaa',1.02,n); fill(c,kit.trim,n); c.restore();
  } else {
    line(c,kit.trim,1,'M-6 -53 L1 -44 L7 -54 M1 -44 L2 -2');
    for(let j=-40;j<=-5;j+=8) oval(c,'#f6dfc4',.1,j,.8,.8);
    fill(c,kit.trim,'M-15 -31 L-11 -42 H-8 L-4 -31 H-7 L-7.9 -34 H-11.6 L-12.6 -31Z M-11 -36 H-8.5 L-10 -39Z');
  }
  fill(c,kit.trim,'M-19 -.4 Q0 3 18 -1 L18 3 Q0 7 -19 3.5Z');
  line(c,'#f4e9d5',1.9,'M-12 0 L-12 4 M12 0 L12 4');
  if(kit===away) line(c,'#c59b6d',.69,'M-2 1 H2.2 V4 H-2Z');
  else line(c,'#f4e9d5',1.9,'M0 1 L0 5');
  c.restore();
}

function arm(c:C,top:Point,elbow:Point,wrist:Point,s:number,kit:Kit,near:boolean,batter:boolean) {
  const body=batter ? kit.knit : skin;
  const cuff=mix(top,elbow,.53);
  let k=bone(c,top,elbow,s,30);
  fill(c,light(c,7,k,body,21),'M-6 2 Q-7 10 -6 18 L-4.9 29 Q-5 33 0 34 Q5.4 34 5.3 30 Q7 19 7 15.8 L6 1Z');
  c.restore();
  k=bone(c,elbow,wrist,s,26);
  fill(c,light(c,6,k,body,10),'M-5 0 Q-5 -4 0 -4.4 Q4.9 -4.3 5.3 0 Q7 6 4.7 14 L3.2 27 H-3.1 L-4.5 16 Q-6.3 8 -5 0Z');
  line(c,'#141e333a',.86,'M-3.1 3 Q0 4 3 1 M-2 9 L-1.2 17');
  line(c,'#ffe5ba52',.62,'M2 6 Q4 10 1.3 20');
  if(batter) {
    fill(c,light(c,5,k,white,24),'M-4 20 Q.1 21.4 4 20 L4 26 H-4Z');
    line(c,kit.trim,.82,'M-4 21 Q.1 22.3 4 21');
  }
  c.restore();
  k=bone(c,top,cuff,s*.9,17);
  fill(c,light(c,10,k,near?white:shade),
    'M-9 15 L-8.7 10 C-13 1 -10 -6 -5 -8 Q2 -11 7 -7 Q10 -5 9 6 L10 10 L8.2 17 Q0 20 -9 17Z');
  fill(c,'#24374a3b','M-9 4 Q-6 10 5 9 L-7 12 L-8 15Z M7 7 L10 4 L8 13 L3 15Z');
  line(c,'#fff5df8f',.7,'M-6 12 Q-2 11 3 11 M-6 -4 Q-1 -8 5 -5 M-8 2 L-7 7 L-2 8');
  line(c,kit.trim,1.26,'M-9 14.5 Q0 18 8.8 14.6');
  line(c,kit.accent,.6,'M-9 16.5 Q0 19.6 8.5 16.7'); c.restore();
}

function bat(c:C,p:BatPose,s:number) {
  const n=dist(p.grip,p.tip)/s;
  c.save(); c.translate(...p.grip); c.rotate(p.bat); c.scale(s,s);
  c.save(); c.scale(n/80,1);
  fill(c,ramp(c,0,3.6,0,-3.7,['#573523','#b47844','#deb174','#fff1c4','#cd8e4b']),
    'M-1 -1.1 Q24 -.7 40 -2.5 Q48 -3.6 77 -3.6 Q80 -3.6 80 0 Q80 3.6 77 3.6 Q52 3.8 40 2.5 Q24 .7 -1 1.1Z');
  line(c,'#7246256f',.44,'M35 -1.6 Q53 -2.5 74 -2.4 M34 .4 Q65 .1 78 1.6 M57 1 Q72 2 78 2');
  line(c,'#65452d',.6,'M50 -2.9 V3 M52 -3 V3.1'); c.restore();
  fill(c,'#212a38','M-12 -2.4 H-10 L-9 -1.4 H12 V1.4 H-9 L-10 2.4 H-12Z');
  line(c,'#968772',.65,'M9 -1.5 L7 1.5 M11 -1.5 L9 1.5 M-7 -1.5 L-9 1.5');
  c.restore();
}
function battingHand(c:C,center:Point,s:number,angle:number,kit:Kit,first:boolean) {
  c.save(); c.translate(...center); c.rotate(angle); c.scale(s,first?-s:s);
  fill(c,ramp(c,-3,4,2,-4,white),'M-3 4 Q-5 2 -4 -3 Q-4 -4 -2 -4 L1.5 -4 Q4 -4 4 -1 L3 3 L.2 5Z');
  fill(c,kit.trim,'M-3 4 L-3 2 L2 2 L3 3 Q0 5 -3 4Z');
  line(c,'#594c4b',.52,'M-2 -3 L-2 0 M0 -4 L0 0 M2 -3 L2 0 M-3 -1 L1 1');
  line(c,'#fff5df',1.65,'M-3 -1 Q0 -2 2 1');
  c.restore();
}

function mitt(c:C,p:PitchPose,s:number) {
  c.save();c.translate(...p.glove);c.rotate(p.gloveTilt);c.scale(s,s);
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
  c.rotate(forearm+Math.PI*.5); c.scale(s,s);
  fill(c,ramp(c,-5,2,5,-3,skin),'M-3 7 Q-6 3 -4 -2 L2 -3 L4 0 Q5 3 2.6 7Z');
  line(c,'#633828a3',.52,'M-3 4 Q.5 3 2 1 M-2 6 L2 5');
  if(held) {
    const g=c.createRadialGradient(-1.5,-1.9,.1,0,0,4);
    g.addColorStop(0,'#fffcef');g.addColorStop(.66,'#eee7ce');g.addColorStop(1,'#aab2b6');
    oval(c,g,0,0,3.8,3.8);
    line(c,'#b0322e',.46,'M-2 -3 Q0 0 -2 3 M-2.4 -1 L-1 -.4 M-2 .3 L-.9 .6 M-2 1.4 L-1.2 1.9');
    line(c,'#9e5b42',1.9,'M-2 5 L-4 1.5 L-3.4 -.6 M3 3 L3.5 -.8 L2 -2.4 M1 3 L1.4 -.8 L.7 -3');
    line(c,'#f3b37d',1.28,'M-3.8 1.5 L-3.4 -.6 M3 3 L3.5 -.8 L2 -2.4 M1 3 L1.4 -.8 L.7 -3');
    line(c,'#ffdeaa',.5,'M2 .6 L2 -1 L1 -3 M3.8 -.4 L2.6 -2.4');
  } else {
    line(c,'#a36247',1.66,'M-3 3 L-5 -.3 L-5 -2 M-3 1 L-4 -4 L-3 -6 M-1 1 L-1.6 -4 L0 -7.5 M1 1 L1 -4 L2.7 -7 M3 2 L3.5 -3 L4.7 -4.4');
    line(c,'#f8bd8c',.97,'M-5 -.3 L-5 -2 M-3 1 L-4 -4 L-3 -6 M-1 1 L-1.6 -4 L0 -7.5 M1 1 L1 -4 L2.7 -7 M3 2 L3.5 -3 L4.7 -4.4');
  }
  c.restore();
}
function contactShadow(c:C,point:Point,w:number,h:number,opacity:number) {
  c.save(); c.translate(...point); c.scale(w,h);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,'rgba(20,16,32,'+opacity+')');g.addColorStop(1,'#231a3300');
  c.fillStyle=g; c.fillRect(-1,-1,2,2); c.restore();
}
function lowerBody(c:C,p:Body,s:number,kit:Kit,dir:number,ground?:number) {
  if(ground!==undefined) {
    contactShadow(c,[p.hip[0],ground],60*s,7*s,.45);
    for(const [x,y] of p.feet) {
      const lift=Math.max(0,(ground-y)/s-5);
      if(lift<22) contactShadow(c,[x+s*dir*4,ground],20*s,3.6*s,.56-lift*.025);
    }
  }
  c.save(); c.translate(...p.hip); c.scale(s,s);
  fill(c,ramp(c,-18,11,14,3,white),'M-18 -3 Q-21 10 -13 17 Q-1 21 13 16 Q19 9 18 -2Z');
  c.restore();
  leg(c,p,0,s,dir,kit);leg(c,p,1,s,dir,kit);
}
export function paintBatter(c:C,p:BatPose,opponent=false,arc=false,wrapped=false) {
  const s=opponent?1.14:1, kit=opponent?away:home, dir=opponent?-1:1;
  c.save(); c.lineJoin=c.lineCap='round';
  lowerBody(c,p,s,kit,dir,opponent?278:0);
  if(wrapped) bat(c,p,s);
  torso(c,p,s,kit);
  portrait(c,p,s,kit,true,dir);
  const handle=(d:number)=>add(p.grip,Math.cos(p.bat)*s*d,Math.sin(p.bat)*s*d);
  const hi=handle(4),lo=handle(-3.4);
  arm(c,p.shoulders[0],p.elbows[0],hi,s,kit,false,true);
  arm(c,p.shoulders[1],p.elbows[1],lo,s,kit,true,true);
  if(arc) {
    c.beginPath(); c.arc(...p.grip,dist(p.grip,p.tip)*.85,p.bat-.43,p.bat);
    c.strokeStyle='#ffead441'; c.lineWidth=s*3; c.stroke();
  }
  if(!wrapped) bat(c,p,s);
  battingHand(c,hi,s,p.bat,kit,true); battingHand(c,lo,s,p.bat,kit,false);
  c.restore();
}
export function paintPitcher(c:C,p:PitchPose,held:boolean,close=false) {
  const s=close?2.29:1,kit=close?home:away;
  c.save(); c.lineJoin=c.lineCap='round';
  lowerBody(c,p,s,kit,1,close?undefined:0);
  const gloveArm=()=>{
    arm(c,p.shoulders[1],p.elbows[1],p.glove,s,kit,!close,false);
    mitt(c,p,s);
  };
  if(close) gloveArm();
  torso(c,p,s,kit);
  portrait(c,p,s,kit,false,1);
  arm(c,p.shoulders[0],p.elbows[0],p.hand,s,kit,true,false);
  throwingHand(c,p,s,held);
  if(!close) gloveArm();
  c.restore();
}
