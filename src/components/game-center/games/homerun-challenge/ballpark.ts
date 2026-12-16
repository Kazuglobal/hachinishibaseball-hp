import { batterPose, pitcherPose } from '../../shared/player-motion';
import { paintBatter, paintPitcher } from '../../shared/player-art';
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

/** The same anatomical rig drives the two camera angles. */
export function drawBatter(c:Ctx,x:number,y:number,scale:number,load:number,swing:number,aimX:number,aimHeight:number,idle=0) {
  c.save(); c.translate(x,y); c.scale(scale/100,scale/100);
  paintBatter(c,batterPose(load,swing,aimX,aimHeight,idle),false,swing>.72 && swing<1.25,swing>1.52 && swing<2.61);
  c.restore();
}

export function drawPitcher(c:Ctx,x:number,y:number,scale:number,phase:number,idle=0) {
  c.save(); c.translate(x,y); c.scale(scale/100,scale/100);
  paintPitcher(c,pitcherPose(phase,idle),phase<1);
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
