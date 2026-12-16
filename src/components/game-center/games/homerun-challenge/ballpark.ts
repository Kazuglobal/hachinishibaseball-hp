import { handSign, type Hand } from '../../shared/handedness';
import type { UniformId } from '../../shared/uniform-preference';
import { BALLPARK_LIGHT } from '../../shared/ballpark-light.generated';
import { batterPose, pitcherPose } from '../../shared/player-motion';
import { paintBatter, paintPitcher } from '../../shared/player-art';
import { clamp, FIELD, fenceDistanceAt, lerp, type PlayResult } from '../../shared/baseball-physics';
import { flightPoint, moundPivotLock, moundFrontLock, randomStream } from './batting';

type Ctx = CanvasRenderingContext2D;
type Point = [number, number];
const tau = 2 * Math.PI;
function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) {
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

/** Cache the photoreal background; game geometry stays in world projection. */
export function drawBallpark(c: Ctx, w: number, h: number, plateScale: number,
  skyline?: HTMLImageElement, clay?: HTMLImageElement) {
  const r = randomStream(187);
  const light = BALLPARK_LIGHT.batting;
  const horizon = h * .30;
  const groundTop = h * .343;
  const x0 = w / 2;
  const y0 = horizon + 1.70 * plateScale;
  const my = horizon + 1.70 * plateScale * 9 / (9 + FIELD.MOUND_TO_PLATE);
  c.fillStyle = fade(c, 0, groundTop, '#7a9dc2', light.sky, '#e7dabb', '#4b5640');
  c.fillRect(0, 0, w, groundTop + 1);
  if (skyline?.naturalWidth) {
    // Align the base of the actual tree line with the projected dry field.
    const fit = Math.max(w/skyline.naturalWidth, groundTop/skyline.naturalHeight);
    const sw = w / fit, sh = groundTop / fit;
    c.drawImage(skyline, (skyline.naturalWidth-sw)/2, skyline.naturalHeight-sh,
      sw, sh, 0, 0, w, groundTop + 1);
  }
  c.fillStyle = fade(c,groundTop,h,...light.clay);
  c.fillRect(0,groundTop,w,h-groundTop);
  if (clay?.naturalWidth) {
    c.globalAlpha = .88;
    c.drawImage(clay,0,groundTop,w,h-groundTop);
    c.globalAlpha = 1;
  } else for(let i = 0; i < 1100; i++) {
    c.fillStyle = r() < .5 ? '#f4eece30' : '#3f352926';
    c.fillRect(r()*w,groundTop+r()*(h-groundTop),.3+r()*.008*w,.12+r()*.0015*h);
  }
  const sun = c.createLinearGradient(0,groundTop,w,h);
  sun.addColorStop(0,'#fff5d717'); sun.addColorStop(1,'#2d344519');
  c.fillStyle = sun; c.fillRect(0,groundTop,w,h-groundTop);
  c.save();
  c.translate(x0 + plateScale*.13,my + plateScale*.018);
  c.scale(plateScale*.65,plateScale*.095);
  const moundShadow = c.createRadialGradient(0,0,.08,0,0,1);
  moundShadow.addColorStop(0,'#3a30273d'); moundShadow.addColorStop(1,'#3b251f00');
  c.fillStyle = moundShadow; c.fillRect(-1,-1,2,2);
  c.restore();
  c.save();
  c.beginPath(); c.ellipse(x0,my,plateScale*.51,plateScale*.073,0,0,tau);
  c.clip();
  c.fillStyle = fade(c,my-plateScale*.073,my+plateScale*.073,light.clay[0],light.clay[1],light.clay[2]);
  c.fillRect(x0-plateScale*.52,my-plateScale*.08,plateScale*1.04,plateScale*.16);
  if (clay?.naturalWidth) {
    c.globalAlpha = .29;
    c.drawImage(clay,x0-plateScale*.52,my-plateScale*.08,plateScale*1.04,plateScale*.16);
  }
  c.restore();
  c.fillStyle = '#eee1c4'; c.fillRect(x0-plateScale*.095,my-2,plateScale*.19,2);
  c.save(); c.translate(x0,y0); c.scale(plateScale,plateScale);
  for(const side of [-1,1]) {
    c.strokeStyle = '#fff1d5af'; c.lineWidth = .012;
    c.strokeRect(side*.34,-.16,side*1.0,.35);
    path(c,[[.22*side,-.04],[2*side,-.44]],'#fff0d1c4',.015);
  }
  path(c,[[-.216,-.05],[.216,-.05],[.216,.01],[0,.064],[-.216,.01]],'#ffeed5');
  c.restore();
}

/** The same anatomical rig drives the two camera angles. */
export function drawBatter(c:Ctx,x:number,y:number,scale:number,load:number,swing:number,aimX:number,aimHeight:number,idle=0,uniform:UniformId='classic',hand:Hand='right') {
  const sign=handSign(hand);
  c.save(); c.translate(x,y); c.scale(sign*scale/100,scale/100);
  paintBatter(c,batterPose(load,swing,sign*aimX,aimHeight,idle),false,swing>.72 && swing<1.25,swing>1.52 && swing<2.61,uniform,hand==='left');
  c.restore();
}

type MoundProjection = {x:number;y:number;scale:number};
/** Convert a world-anchored point on the cleat into the body-local ankle.
 * On the push, the heel rises about the lead-side stud; it does not skate
 * around the ankle while the pitcher advances off the rubber. */
export function moundShoeAnchor(body:MoundProjection,anchor:MoundProjection,
  rest:Point,restAngle:number,angle:number,foot:Point,locked:number):Point {
  const scale=body.scale/100, ratio=anchor.scale/body.scale;
  const stud=(r:number):Point=>[11*Math.cos(r)-2*Math.sin(r),11*Math.sin(r)+2*Math.cos(r)];
  const set=stud(restAngle), now=stud(angle);
  return [
    lerp(foot[0],(rest[0]+set[0])*ratio+(anchor.x-body.x)/scale-now[0],locked),
    lerp(foot[1],(rest[1]+set[1])*ratio+(anchor.y-body.y)/scale-now[1],locked),
  ];
}
export function drawPitcher(c:Ctx,body:MoundProjection,rubber:MoundProjection,plant:MoundProjection,phase:number,idle=0,hand:Hand='right',uniform:UniformId='classic') {
  const sign=handSign(hand);
  const pose=pitcherPose(phase,idle), start=pitcherPose(0), step=pitcherPose(.80);
  const projected=body.scale/100;
  pose.feet[0]=moundShoeAnchor(body,rubber,start.feet[0],start.toes[0],pose.toes[0],pose.feet[0],moundPivotLock(phase));
  pose.feet[1]=moundShoeAnchor(body,plant,step.feet[1],step.toes[1],pose.toes[1],pose.feet[1],moundFrontLock(phase));
  c.save(); c.translate(body.x,body.y); c.scale(sign*projected,projected);
  paintPitcher(c,pose,phase<1,false,uniform,hand==='left');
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
  const light = BALLPARK_LIGHT.fielding;
  c.fillStyle = fade(c,0,h,light.sky,'#94aeb2',light.clay[2]); c.fillRect(0,0,w,h);
  const wall = Array.from({length:91},(_,i) => at(fenceDistanceAt(i-45),i-45));
  const top = Array.from({length:91},(_,i) => at(fenceDistanceAt(i-45),i-45,FIELD.FENCE_HEIGHT));
  path(c, [...wall,at(0,0)], light.clay[1]);
  for(let i = -45; i <= 39; i+=12) path(c,[at(0,0),...wall.slice(i+45,i+52)],'#bea98e');
  path(c, [...wall,...top.slice().reverse()], '#253d36');
  path(c, top, '#f4c65c',2);
  for (let i = 0; i < 6; i++) {
    path(c,wall.map(([x,y])=>[x+(x-w/2)*i*.024,y-h*(.042+i*.018)] as Point),'#56728166',2);
  }
  const base = FIELD.BASE_PATH;
  const bases = [at(0,0),at(base,-45),at(Math.SQRT2*base,0),at(base,45)];
  path(c,[...bases,bases[0]],light.clay[1],h*.033);
  ellipse(c,...at(FIELD.MOUND_TO_PLATE,0),h*.021,h*.012,light.clay[1]);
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
