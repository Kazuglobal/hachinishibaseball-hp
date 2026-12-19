/** Face ink for the pitching rig, in head-local coordinates. No external
 * portraits, textures, or per-frame SVG strings; paths are cached once. */
type C=CanvasRenderingContext2D;
type Ink=string|CanvasGradient;
type Dir=-1|1;
const paths=new Map<string,Path2D>();
function path(d:string) {
  let p=paths.get(d);
  if(!p){p=new Path2D(d);paths.set(d,p);}
  return p;
}
function fill(c:C,ink:Ink,d:string) {c.fillStyle=ink;c.fill(path(d));}
function stroke(c:C,ink:string,width:number,d:string) {
  c.strokeStyle=ink;c.lineWidth=width;c.stroke(path(d));
}
function grad(c:C,x:number,y:number,x1:number,y1:number,...colors:string[]) {
  const g=c.createLinearGradient(x,y,x1,y1);
  colors.forEach((value,i)=>g.addColorStop(i/(colors.length-1),value));
  return g;
}
function haze(c:C,x:number,y:number,r:number,core:string,edge:string) {
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,core);g.addColorStop(1,edge);
  return g;
}
function ellipse(c:C,ink:Ink,x:number,y:number,rx:number,ry:number) {
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=ink;c.fill();
}

/** Move features around a single head surface. Nose projects further than
 * the mouth; the far eyelid gets narrower with a turn, not a mirror sticker. */
export function pitcherFaceLandmarks(yaw:number) {
  yaw=Math.max(-.84,Math.min(.84,yaw));
  const point=(angle:number,radius:number)=>Math.sin(yaw+angle)*radius;
  const eye=(dir:Dir)=>{
    const azimuth=yaw+dir*.40;
    return {x:point(dir*.40,10.1),width:.25+.75*Math.max(0,Math.cos(azimuth)),height:dir*Math.sin(yaw)*.44};
  };
  return {eyes:[eye(-1),eye(1)] as const,noseX:point(0,12.4),mouthX:point(0,8.5),turn:Math.sin(yaw)};
}

const outline='M-9.8 -6 Q-10.7 -2.3 -9.2 2.8 Q-8.7 5.4 -7.4 7.1 Q-6.1 9.9 -3.4 11.3 Q-.5 13.0 2 12 Q5.2 11.2 6.8 8.8 Q8.3 6.6 9.5 3.4 Q10.4 -.9 9.6 -6 Q.3 -9.5 -9.8 -6Z';
const eyelid='M-2.35 .12 Q-1.5 -1.0 -.18 -.86 Q.98 -.86 2.24 -.17 Q1.54 .74 .2 .92 Q-.96 .93 -2.35 .12Z';
const frontEar='M-.5 -2.9 Q1.8 -3.7 2.25 -1.6 Q2.4 -.2 1.55 1.1 Q1.35 3.05 .12 3.2 Q-.8 3.18 -1.06 1.8 L-1.38 -.9Z';

function ear(c:C,x:number,y:number,dir:Dir,scale:number,key:number) {
  c.save();c.translate(x,y);c.scale(dir*scale,1);
  fill(c,grad(c,-1,key*.8,2,-2.7,'#774743','#a86759','#c78e72','#deb294'),frontEar);
  fill(c,'#804f49b9','M-.45 -.9 Q.25 -2.1 1.44 -2 Q1.95 -1.21 1 -.6 Q.17 -.77 -.06 .53 Q-.3 1.46 -.75 1.78Z');
  stroke(c,'#f3c4a691',.34,'M.16 -2.5 Q1.65 -3 1.88 -1.58 M1.1 .2 Q.52 1.82 .25 2.42');
  fill(c,'#573438ba','M-.56 .26 Q.02 -.06 .33 .39 L.05 1.17 L-.6 1.01Z');
  c.restore();
}

/** Call before the cap: this models shape and light; the visor itself is
 * drawn over the forehead, not over the entire eye line. */
export function paintPitcherFaceFront(c:C,yaw:number,keyX:number,focus:number) {
  const {eyes,noseX,mouthX,turn}=pitcherFaceLandmarks(yaw);
  const key=keyX<0?-1:1;
  ear(c,-9.4+turn*.95,1.3,-1,1-.28*turn,key);
  ear(c,9.4+turn*.95,1.3,1,1+.28*turn,key);
  c.save();c.translate(.5*turn,0);
  fill(c,grad(c,key*11,-2,-key*10,8,'#d6ad8b','#bd876c','#a76c56','#805148'),outline);
  c.clip(path(outline));
  // Skylight fills the shadow below the cap; cheek and jaw retain volume.
  fill(c,grad(c,0,-6,0,12,'#29334f72','#5144521f','#c5816400','#623b436c'),outline);
  fill(c,haze(c,key*5.5+turn*1.2,4,7.9,'#ead2ac8a','#f5c9a300'),outline);
  fill(c,haze(c,-key*6+turn*1.3,3.4,6.4,'#82515a67','#a77d6e00'),outline);
  fill(c,grad(c,0,7,0,13,'#71646d00','#4f3c4b69'),
    'M-9 5 Q-5 8.9 -2.7 8.6 Q.7 7.8 3.35 8.9 Q6.8 7.9 9.75 4 L10.8 13 H-10.8Z');
  fill(c,grad(c,0,-5,0,2.9,'#253248b5','#3f33466e','#6d53522b','#62556400'),outline);
  // Sideburns border the temple instead of an angular skin patch.
  fill(c,'#393035c7','M-10.2 -6 L-8.3 -6 L-8.8 -2.2 L-8.8 .4 L-9.68 1.8Z M9.5 -5.8 L8.0 -5.5 L8.72 -1.35 L8.6 .5 L9.87 1.8Z');
  for(const [i,e] of eyes.entries()) {
    c.save();c.translate(e.x,.54+e.height);c.scale(e.width,1);
    const crease=grad(c,0,-3,0,2,'#55434a44','#53435983','#875b5a39','#ad796500');
    fill(c,crease,'M-3.2 -.35 Q-2.6 -2.55 -.9 -2.62 Q1.72 -2.85 3.07 -.55 Q2.6 1.38 .25 1.8 Q-2.55 1.46 -3.2 -.35Z');
    fill(c,'#4f3332e4','M-2.9 -1.84 Q-1.72 -3.30 .25 -2.92 Q1.61 -2.78 2.65 -1.86 L2.37 -1.56 Q.92 -2.09 -.22 -2.14 Q-1.6 -2.04 -2.85 -1.49Z');
    c.save();c.scale(.95,.82-.12*focus);
    fill(c,'#c8ad9e',eyelid);c.save();c.clip(path(eyelid));
    const pupil=-turn*.73+(i===0?.16:-.15);
    ellipse(c,'#5e463a',pupil,.03,.85,1.0);
    ellipse(c,'#30262a',pupil,.10,.59,.80);
    ellipse(c,'#eacbb0a0',pupil+key*.26,-.23,.18,.18);
    c.restore();
    stroke(c,'#48302e',.57,'M-2.28 .07 Q-.36 -1.55 2.28 -.19');
    stroke(c,'#91564f',.27,'M-1.8 .65 Q.12 1.35 1.87 .39');
    c.restore();c.restore();
  }
  // Nose has a bridge, lit plane, wings and nostrils; avoid a drawn L.
  c.save();c.translate(noseX,0);c.transform(1,0,-turn*.27,1,0,0);
  fill(c,grad(c,key*2.6,.8,-key*2.5,3,'#ecc9a291','#d9a689bc','#a1695970','#623d4389'),
    'M-1.15 -.91 Q-1.05 1.26 -1.63 2.74 L-2.58 4.56 Q-2.37 5.68 -.98 5.24 Q.08 6.12 1.12 5.37 Q2.3 5.69 2.65 4.53 L1.64 2.65 Q1.13 .64 1.19 -.74Z');
  stroke(c,'#f4d3ad62',.37,'M-.4 .64 Q-.46 2.63 -.73 3.37 Q-.24 3.8 .69 4.13');
  fill(c,'#75443d8c','M-2.21 4.7 Q-1.76 3.94 -.97 4.76 Q-1.11 5.19 -2.02 5.02Z M1.01 4.87 Q1.59 4.24 2.13 4.64 Q2.1 5.18 1.23 5.19Z');
  stroke(c,'#8a564b52',.31,'M-.72 5.73 L-.91 6.71 M.81 5.71 L.97 6.63');
  c.restore();
  c.save();c.translate(mouthX,0);c.scale(1-.18*Math.abs(turn),1);
  const mouth=7.79+.18*focus;
  c.translate(0,mouth);
  fill(c,grad(c,0,-1,0,1.8,'#a57263','#935951','#c18b76','#b08470'),
    'M-3.19 .20 Q-1.85 -.64 -.67 -.65 Q0 -.36 .55 -.66 Q1.92 -.58 3.22 .08 Q1.37 .96 .1 1.09 Q-1.44 1.03 -3.19 .20Z');
  stroke(c,'#693c3b',.43,'M-3.17 .15 Q-1.77 -.1 -.53 -.22 Q.24 .03 .94 -.23 Q2.34 -.05 3.19 .10');
  stroke(c,'#edbda153',.31,'M-1.26 .62 Q.25 .88 1.42 .56');
  fill(c,haze(c,0,2.78,3.5,'#e7bfa279','#c79d8400'),'M-3.6 3.6 L-2 1.85 Q0 1.31 2.2 2.1 L3.3 3.6Z');
  c.restore();
  c.restore();
}

const nape='M-10.6 -4.3 Q-.8 -9.3 9.6 -4.6 L10.3 1.5 Q9.3 5.8 7.71 7.6 L5.7 8.5 Q1.4 11.6 -3.7 10.6 Q-8 8.4 -9.52 5.2 Q-10.81 2.61 -10.6 -4.3Z';
export function paintPitcherNape(c:C,yaw:number,keyX:number) {
  const {turn}=pitcherFaceLandmarks(yaw);
  const key=keyX<0?-1:1;
  ear(c,-9.95+turn*.67,1.9,-1,.73+.24*turn,key);
  ear(c,9.57+turn*.67,2.02,1,.82+.24*turn,key);
  fill(c,grad(c,key*9,4,-key*10,9,'#debb96','#aa7661','#7c514a'),nape);
  c.save();c.clip(path(nape));
  fill(c,grad(c,0,-5,0,11,'#312931','#33262c','#4f3834','#624742'),
    'M-11 -6 L10.5 -6 L10.5 -1.1 Q9.4 1.8 7.8 2.66 Q6.4 4.55 6.1 6.45 L4.95 6.2 L4.4 7.85 L3.2 7.22 L2.35 8.34 L.82 7.7 L-.21 8.52 L-1.37 7.82 L-2.34 8.2 L-3.3 7.15 L-4.4 7.4 Q-6 5.94 -6.52 4.6 L-7.7 4.44 Q-9.6 2.21 -11 -1Z');
  stroke(c,'#a2725b37',.34,'M-8 -.6 Q-7.6 3.19 -6.52 4.48 M-5 1.7 L-4 6.3 M-2.7 3.6 Q-2.88 5.22 -2 7 M1 3.25 L.85 7.51 M3.82 2.04 Q3.44 4.4 3.07 6.95 M6.9 .79 Q6.4 2.94 5.42 4.45');
  fill(c,grad(c,0,6,0,10.5,'#5d373e3d','#77524800'),
    'M-7.3 6.2 Q-2.6 9.8 0 8.2 Q5.2 7.1 7.3 5.5 L7.3 10.8 H-7.3Z');
  c.restore();
}
