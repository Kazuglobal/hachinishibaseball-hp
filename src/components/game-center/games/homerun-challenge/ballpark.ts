import { handSign, type Hand } from '../../shared/handedness';
import type { UniformId } from '../../shared/uniform-preference';
import { infieldClay, stands, turfGrain, vignette, wash } from '../../shared/stadium';
import type { Venue } from '../../shared/game-settings';
import { BALLPARK_LIGHT } from '../../shared/ballpark-light.generated';
import { homerunBatterPose, pitcherPose, type BattingFrame } from '../../shared/player-motion';
import { paintBatter, paintPitcher } from '../../shared/player-art';
import { FIELD, lerp } from '../../shared/baseball-physics';
import { moundPivotLock, moundFrontLock, randomStream } from './batting';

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
  skyline?: HTMLImageElement, clay?: HTMLImageElement, venue: Venue = 'school') {
  const r = randomStream(187);
  const light = BALLPARK_LIGHT.batting;
  const horizon = h * .30;
  const groundTop = h * .343;
  const x0 = w / 2;
  const y0 = horizon + 1.70 * plateScale;
  const my = horizon + 1.70 * plateScale * 9 / (9 + FIELD.MOUND_TO_PLATE);
  const night = venue === 'night';
  if (night) {
    stands(c, skyline, w, groundTop, 'outfield');
    const battersCircle = y0 - plateScale * .435;
    c.fillStyle = wash(c, groundTop, h, '#69904b', '#47833e', '#387342', '#1a4f38');
    c.fillRect(0, groundTop, w, h - groundTop);
    // Perspective mowing bands, tangent to the foul lines.
    const fieldAt = (x: number, depth: number): Point => {
      const m = plateScale * 9 / (9 + depth);
      return [x0 + x * m, horizon + 1.7 * m];
    };
    for (let i = -8; i <= 8; ++i) {
      const a = i * 12;
      path(c,[fieldAt(a - 40, 40),fieldAt(a + 6 - 40, 40),
        fieldAt(a + 9, -3),fieldAt(a + 3, -3)],'#bcd16d20');
    }
    c.fillStyle = '#397443';
    c.fillRect(0, groundTop, w, Math.max(0, fieldAt(0,40)[1] - groundTop));
    // A narrow strip of basepath dirt and the second-base bag behind the pitcher.
    const second = fieldAt(0, Math.SQRT2 * FIELD.BASE_PATH);
    c.fillStyle = '#9f674a';
    c.fillRect(0, second[1] - h*.006, w, h*.017);
    c.fillStyle = '#fff9ed';
    c.fillRect(x0 - plateScale*.043, second[1] - 1, plateScale*.086, 2);
    turfGrain(c,w,groundTop,h);
    c.save();
    c.beginPath();
    c.ellipse(x0, y0 + plateScale*.39, plateScale*2.84, y0 + plateScale*.39 - battersCircle, 0, 0, tau);
    c.clip();
    infieldClay(c,clay,w,battersCircle,h);
    c.fillStyle = wash(c,battersCircle,h,'#c0845940','#50372b35','#201d302e');
    c.fillRect(0,battersCircle,w,h-battersCircle);
    c.restore();
    // Fixed foot scuffs use the same coordinates as each batter's box.
    for (const side of [-1,1]) {
      for (const offset of [-.25,.16]) {
        const x = x0 + (.86 + offset) * side * plateScale;
        const y = y0 - (.05 - offset*.1)*plateScale;
        c.save(); c.translate(x,y); c.scale(plateScale, plateScale*.34);
        const g = c.createRadialGradient(0,0,.02,0,0,.31);
        g.addColorStop(0,'#4523177a'); g.addColorStop(1,'#3c1b1400');
        c.fillStyle = g; c.fillRect(-.31,-.31,.62,.62);
        c.restore();
        for (let i=0; i<125; i++) {
          c.fillStyle = r()<.6 ? '#431b1554' : '#ecd3a266';
          c.fillRect(x+(r()+r()-1)*.32*plateScale,y+(r()+r()-1)*.084*plateScale,.4+r()*3,.4+r());
        }
      }
    }
    for(const side of [-1,1]) {
      const start = fieldAt(side * 1.03,1.03);
      const end = fieldAt(side * 20,20);
      path(c,[start,end],'#f5f8e4b8', Math.max(1,plateScale*.013));
    }
  } else {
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
  c.fillStyle = night ? wash(c, my-plateScale*.073,my+plateScale*.073,'#d39067','#b66b4c','#804225') :
    fade(c,my-plateScale*.073,my+plateScale*.073,light.clay[0],light.clay[1],light.clay[2]);
  c.fillRect(x0-plateScale*.52,my-plateScale*.08,plateScale*1.04,plateScale*.16);
  if (clay?.naturalWidth) {
    c.globalAlpha = .29;
    c.drawImage(clay,x0-plateScale*.52,my-plateScale*.08,plateScale*1.04,plateScale*.16);
  }
  c.restore();
  c.fillStyle = '#eee1c4'; c.fillRect(x0-plateScale*.095,my-2,plateScale*.19,2);
  c.save(); c.translate(x0,y0); c.scale(plateScale,plateScale);
  for(const side of [-1,1]) {
    const line: Point[] = [[.325*side,-.157],[1.26*side,-.157],[1.49*side,.185],[.39*side,.185],[.325*side,-.157]];
    path(c,line,'#fff9e2c2',.018);
    if (!night) path(c,[[.92*side,-.174],[2*side,-.38]],'#fff0d1c4',.015);
    for (let i=0; i<520; i++) {
      const n = Math.floor(r()*4), p = r();
      c.fillStyle = r()>.36 ? '#fff9de9e' : '#714d33a3';
      c.fillRect(lerp(line[n][0],line[n+1][0],p)+(r()-.5)*.04,
        lerp(line[n][1],line[n+1][1],p)+(r()-.5)*.037, r()*.014+.003,r()*.008+.003);
    }
  }
  path(c,[[-.216,-.05],[.216,-.05],[.216,.022],[0,.078],[-.216,.022]],'#6a4734');
  path(c,[[-.216,-.05],[.216,-.05],[.216,.01],[0,.064],[-.216,.01]],'#ffeed5');
  c.restore();
  if (night) vignette(c,w,h);
}

/** The same anatomical rig drives the two camera angles. */
export function drawBatter(c:Ctx,x:number,y:number,scale:number,frame:BattingFrame,aimX:number,aimHeight:number,idle=0,uniform:UniformId='classic',hand:Hand='right',jersey=8,reducedMotion=false) {
  const sign=handSign(hand);
  c.save(); c.translate(x,y); c.scale(sign*scale/100,scale/100);
  paintBatter(c,homerunBatterPose(frame.load,frame.swing,sign*aimX,aimHeight,idle,frame.landing),false,uniform,hand==='left',jersey,reducedMotion);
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
const setPose=pitcherPose(0), plantPose=pitcherPose(.80);
export function drawPitcher(c:Ctx,body:MoundProjection,rubber:MoundProjection,plant:MoundProjection,phase:number,idle=0,hand:Hand='right',uniform:UniformId='gray-red') {
  const sign=handSign(hand);
  const pose=pitcherPose(phase,idle);
  const projected=body.scale/100;
  pose.feet[0]=moundShoeAnchor(body,rubber,setPose.feet[0],setPose.toes[0],pose.toes[0],pose.feet[0],moundPivotLock(phase));
  pose.feet[1]=moundShoeAnchor(body,plant,plantPose.feet[1],plantPose.toes[1],pose.toes[1],pose.feet[1],moundFrontLock(phase));
  c.save(); c.translate(body.x,body.y); c.scale(sign*projected,projected);
  paintPitcher(c,pose,phase<1,false,uniform,hand==='left');
  c.restore();
}
