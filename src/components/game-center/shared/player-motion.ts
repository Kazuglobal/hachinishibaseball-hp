import { clamp, lerp } from './baseball-physics';
import { SWING_MS, WINDUP_MS } from '../games/strike-pitching/pitch-model';

/** Canvas-space landmarks. [0] is always the trail / throwing side. */
export type Point = [number, number];
type Pair = [Point, Point];
interface Athlete {
  hip: Point; neck: Point; head: Point;
  elbows: Pair; knees: Pair; feet: Pair; shoulders: Pair;
  toes: [number, number];
  torso: number; turn: number; headTilt: number;
}
export interface BatPose extends Athlete { grip: Point; tip: Point; bat: number }
export interface PitchPose extends Athlete { hand: Point; glove: Point; gloveTilt: number }

const step = (a: number, b: number, t: number) => {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const offset = ([x,y]: Point, dx: number, dy: number): Point => [x + dx, y + dy];
const blend = (a: Point, b: Point, t: number): Point => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** Nonuniform cubic pose track. No stops between keys, no overshoot at a planted foot. */
type Key = [time: number, x: number, y: number];
function track(t: number, ...keys: Key[]): Point {
  const last = keys.length - 1;
  if (t <= keys[0][0]) return [keys[0][1], keys[0][2]];
  if (t >= keys[last][0]) return [keys[last][1], keys[last][2]];
  let k = 0;
  while (k < last - 1 && t > keys[k+1][0]) ++k;
  const a = keys[k], b = keys[k+1], span = b[0] - a[0];
  const f = (t - a[0]) / span, smooth = f * f * (3 - 2*f);
  function tangent(i: number, d: number) {
    if (i === 0 || i === last) return 0;
    const [p,q,r] = [keys[i-1], keys[i], keys[i+1]];
    const l = (q[d] - p[d]) / (q[0] - p[0]);
    const h = (r[d] - q[d]) / (r[0] - q[0]);
    return l * h <= 0 ? 0 : 2*l*h / (l+h);
  }
  const value = (d: number) => lerp(a[d], b[d], smooth) +
    span * f * (1-f) * ((1-f)*tangent(k,d) - f*tangent(k+1,d));
  return [value(1), value(2)];
}

/** Allow foreshortening, but not an elbow floating beyond either arm segment. */
function elbow(shoulder: Point, hand: Point, hint: Point, radius: number): Point {
  const center = blend(shoulder, hand, .5);
  const dx = hint[0]-center[0], dy = hint[1]-center[1];
  const ax = center[0]-shoulder[0], ay = center[1]-shoulder[1];
  const dot = Math.abs(dx*ax + dy*ay), length2 = dx*dx + dy*dy;
  const room = Math.max(0, radius*radius - ax*ax - ay*ay);
  const f = length2 < .0001 ? 0 : Math.min(1, (Math.sqrt(dot*dot + room*length2) - dot) / length2);
  return offset(center, dx*f, dy*f);
}

export const FOLLOW_MS = 220;
export const BARREL = .85;
/** 0 = waiting, 1 = contact, 2 = finish, 3 = back to ready. */
export function swingPhase(ms: number, contactMs: number) {
  if (ms < 0) return clamp(1 + ms/contactMs, 0, 1);
  if (ms <= FOLLOW_MS) return 1 + ms/FOLLOW_MS;
  return 2 + step(FOLLOW_MS, 795, ms);
}

/** A single swing for the two cameras. Hips open first, then shoulders, hands, barrel. */
export function batterPose(load: number, swing: number, aimX: number, aimHeight: number, idle = 0): BatPose {
  const reset = step(2, 3, swing), active = 1-reset;
  const prepare = step(.18, .88, load) * active;
  const stride = step(0,.47,swing)*active, hips = step(.06,.92,swing)*active;
  const chest = step(.27,1.24,swing)*active, through = step(.96,1.77,swing)*active;
  const follow = step(1.19,1.96,swing)*active;
  const coil = prepare*(1-stride);
  const breath = idle*(1-step(0,.5,swing)*active);
  const low = clamp((81-aimHeight)/50,-.65,1), reach = clamp((aimX-85)/46,-.8,1);
  const adjust = step(.16,.93,swing)*(1-step(1.03,1.61,swing));
  const hip: Point = [1-9*coil+4*stride+7*hips+4*through, -84+2*prepare+2*stride-4*through+7*low*adjust+breath*.7];
  const neck = offset(hip, 8 - 3*coil + 6*chest + (10*reach + 7*low)*adjust - 9*follow,
    -54 + 4*low*adjust - 2*follow + breath*.8);
  const head = offset(neck, 7-3*follow-2*hips,-17+2*adjust);
  const lift = Math.sin(Math.PI * step(.44, 1.27, load+stride*.46)) * prepare * (1-stride);
  const pivot = .52*step(.35,1.49,swing)*active;
  // Rotate the back cleat about its toe, not the middle of the shoe.
  const feet: Pair = [[-32+15*(1-Math.cos(pivot)),-3-15*Math.sin(pivot)],
    [31-8*coil*step(.44,.86,load)+11*stride, -4-12*lift-5*Math.sin(Math.PI*reset)]];
  const knees: Pair = [[-23-4*coil+17*hips+7*through,-44+2*hips+4*low*adjust],
    [28-8*coil+9*stride+2*hips,-45-11*lift+4*low*adjust]];
  const width = 15 - 4*chest + 3*through, tilt = 2*coil - 6*chest + 9*through;
  const shoulders: Pair = [offset(neck,-width,9-tilt), offset(neck,width,9+tilt)];
  // The projected bat shortens as it turns towards the lens. Its sweet spot
  // passes exactly through the selected plate coordinate on the scoring tick.
  const handX = 21 + 13*reach, handY = -105 + 20*low;
  const dx = aimX-handX, dy = -aimHeight-handY;
  const factor = Math.min(1, 68/Math.max(.01,Math.hypot(dx,dy)));
  const gx = aimX-dx*factor, gy = -aimHeight-dy*factor;
  const grip = track(swing,
    [0,-16-9*prepare,-136-6*prepare+breath*1.5], [.35,-18,-132],
    [.72,lerp(-6,gx,.37),lerp(-112,gy,.55)], [1,gx,gy],
    [1.22,lerp(gx,53,.72),lerp(gy,-116,.35)], [1.62,48,-135],
    [1.91,17,-142], [2.35,11,-142], [2.76,-9,-134], [3,-16,-136+breath*1.5]);
  const vector = track(swing,
    [0,-37+14*prepare+3*breath,-67-5*prepare], [.33,-51,-52], [.57,-59,-12],
    [.76,-12,24+low*8], [1,dx*factor/BARREL,dy*factor/BARREL],
    [1.22,60,10+low*13], [1.45,20,-22], [1.73,-39,-42],
    [1.96,-65,-23], [2.3,-64,-22], [2.77,-52,-53], [3,-37+3*breath,-67]);
  const tip = offset(grip,...vector);
  const back = offset(shoulders[0], -22-4*coil+20*chest+19*through, 9-5*coil+15*chest-20*through);
  const front = offset(shoulders[1], -6-5*coil+16*chest-17*through, 20+4*coil+3*chest-5*through);
  return { hip, neck, head, shoulders, knees, feet, grip, tip, bat: Math.atan2(vector[1],vector[0]),
    elbows:[elbow(shoulders[0], grip, back, 31), elbow(shoulders[1], grip, front, 32)],
    torso: .97-.09*chest+.04*through, turn: .45*chest+.36*through-.08*coil,
    headTilt: .12-.08*coil+.1*low*adjust-.17*follow, toes:[pivot,.04+.32*lift] };
}

/** Pitcher's view. The ball crossing and the swing use the same time origin. */
export function awayBatterPose(t:number, tx:number, ty:number, swing:boolean, missed:boolean, idle:number): BatPose {
  const x = 328, y = 278, s = 1.14;
  const load = step(-405,-148,t)*(1-step(32,446,t));
  const phase = swing ? swingPhase(t,SWING_MS) : 0;
  const p = batterPose(load,phase,(x-tx)/s,(y-ty)/s,idle);
  // Result is known only after contact. Never warp the bat on that frame.
  const miss = swing && missed ? step(0,142,t)*(1-step(210,560,t)) : 0;
  const project = ([a,b]:Point):Point => [x-a*s, y+b*s];
  const upper = (pt:Point):Point => offset(project(pt),-5*miss,7*miss);
  return {
    hip: project(p.hip), neck: upper(p.neck), head: upper(p.head), headTilt: -p.headTilt-.1*miss,
    elbows: [upper(p.elbows[0]),upper(p.elbows[1])], shoulders: [upper(p.shoulders[0]),upper(p.shoulders[1])],
    feet:[project(p.feet[0]), project(p.feet[1])], knees:[project(p.knees[0]),project(p.knees[1])],
    toes:[-p.toes[0],-p.toes[1]], turn:p.turn, torso:p.torso, grip:upper(p.grip), tip:upper(p.tip),
    bat: Math.atan2(Math.sin(p.bat),-Math.cos(p.bat)),
  };
}

/** Front camera, fractions of this pitch's windup. Toe lands at .86,
 * pelvis opens before the chest; the arm continues across after release. */
export function pitcherPose(phase: number, idle = 0): PitchPose {
  const t = phase, recover = step(1.43,1.98,t);
  const gather = step(.02,.40,t)*(1-step(.47,.81,t));
  const push = step(.48,.94,t)*(1-recover);
  const rotate = step(.72,1.07,t)*(1-recover);
  const finish = step(.97,1.32,t)*(1-recover);
  const breath = idle*(1-step(0,.5,t)+recover);
  const hip: Point = [-6-10*gather+15*push+8*finish,-87-4*gather+6*push+6*finish+breath*.6];
  const neck = offset(hip, -2-3*gather-6*push+11*rotate+9*finish,
    -55-1.5*gather+3*rotate+17*finish+breath*.9);
  const head = offset(neck, 1+2*gather-4*rotate+6*finish,-19+4*finish);
  const feet: Pair = [
    track(t,[0,-20,-3],[.94,-20,-3],[1.11,-17,-22],[1.28,-27,-64],
      [1.39,-26,-60],[1.68,-20,-3],[1.98,-20,-3]),
    track(t,[0,15,-4],[.14,11,-11],[.4,-16,-61],[.5,-17,-63],
      [.7,12,-32],[.86,29,-4],[1.68,29,-4],[1.82,22,-13],[1.98,15,-4]),
  ];
  const knees:Pair = [
    track(t,[0,-18,-46],[.45,-21,-48],[.85,-12,-44],[1.13,-1,-37],
      [1.38,1,-47],[1.71,-9,-46],[1.98,-18,-46]),
    track(t,[0,19,-47],[.18,16,-61],[.44,14,-105],[.53,15,-101],
      [.74,33,-70],[.9,30,-44],[1.11,33,-39],[1.45,31,-42],[1.98,19,-47]),
  ];
  const half = 15-5*gather-3*push+4*rotate;
  const slope = 3*gather+8*push-13*finish;
  const shoulders:Pair = [offset(neck,-half,8-slope),offset(neck,half,8+slope)];
  const hand = track(t,[0,-2,-127+breath*2],[.37,-13,-138],[.49,-14,-134],
    [.63,-39,-102],[.75,-62,-123],[.88,-60,-164],[.96,-46,-183],
    [1,-35,-185],[1.066,-8,-142],[1.17,29,-75],[1.29,43,-67],
    [1.51,27,-82],[1.72,-14,-104],[1.98,-2,-127+breath*2]);
  const arm = track(t,[0,-34,-109],[.47,-39,-119],[.64,-49,-124],[.77,-49,-145],
    [.92,-32,-158],[1,-20,-160],[1.1,1,-115],[1.31,17,-81],[1.7,-21,-95],[1.98,-34,-109]);
  const glove = track(t,[0,4,-127+breath*2],[.45,-7,-137],[.69,39,-146],
    [.82,47,-135],[1,27,-111],[1.32,28,-90],[1.68,30,-101],[1.98,4,-127+breath*2]);
  const tuck = offset(shoulders[1],12+8*push,20-12*push+7*finish);
  return { hip,neck,head,knees,feet,shoulders,hand,glove,
    elbows:[elbow(shoulders[0],hand,arm,34),elbow(shoulders[1],glove,tuck,32)],
    toes:[-.04-.97*finish*(1-step(1.42,1.68,t)),.07+.59*gather], torso:.93-.18*gather-.04*push,
    turn:-.2*gather+.34*rotate+.25*finish, headTilt:.05+.09*rotate+.14*finish,
    gloveTilt:.48-.94*push+.37*finish };
}

/** Centre-field camera. Foreground player is cropped below the thighs.
 * Follow the projected release coordinate, never a separate hand target. */
export function homePitcherPose(ms:number, releaseX:number, releaseY:number, idle:number):PitchPose {
  const t = ms/WINDUP_MS;
  const reset = step(1.45,3.1,t);
  const lift = step(-1,-.58,t)*(1-step(-.58,-.16,t));
  const drive = step(-.66,-.04,t)*(1-reset);
  const open = step(-.43,.13,t)*(1-reset);
  const follow = step(-.03,.91,t)*(1-reset);
  const rest = idle*(1-step(-1,-.41,t)+reset);
  const hip:Point = [28-9*lift+25*drive+7*follow,302-10*lift+6*drive+5*follow+rest];
  const neck = offset(hip,8-5*lift+7*open+23*follow,-124+5*open+37*follow+rest);
  const head = offset(neck, 12+2*lift+7*follow, -42+5*follow);
  const half = 34-8*lift-6*drive+7*open;
  const slope = 5*lift+12*open-21*follow;
  const shoulders:Pair = [offset(neck,half,17-slope),offset(neck,-half,17+slope)];
  const feet:Pair = [
    track(t,[-1,8,495],[0,8,495],[.96,-36,363],[1.35,-41,374],[2.67,8,495]),
    track(t,[-1,73,474],[-.62,53,330],[-.22,120,435],[-.16,126,445],
      [1.83,126,445],[2.47,97,414],[3.1,73,474]),
  ];
  const knees:Pair = [
    track(t,[-1,21,395],[-.47,6,388],[.56,34,388],[1.1,30,357],[3.1,21,395]),
    track(t,[-1,66,381],[-.59,93,257],[-.39,123,288],[-.16,104,360],
      [.74,107,365],[2.39,92,351],[3.1,66,381]),
  ];
  const hand = track(t,[-1,97,181+rest*2],[-.66,87,166],[-.5,125,206],
    [-.37,157,191],[-.22,159,121],[-.085,118,96],[0,releaseX,releaseY],
    [.11,163,137],[.28,151,228],[.6,52,292],[.92,22,297],
    [1.43,32,292],[2.02,93,342],[2.44,125,294],[3.1,97,181+rest*2]);
  const arm = track(t,[-1,125,226],[-.64,94,222],[-.51,82,198],[-.41,111,165],[-.23,125,159],
    [0,136,157],[.25,136,185],[.37,147,218],[.52,123,269],
    [.82,97,278],[1.49,92,282],[1.98,135,284],[2.44,151,249],[2.71,148,233],[3.1,125,226]);
  const glove = track(t,[-1,77,185+rest*2],[-.61,65,168],[-.32,13,163],
    [-.13,16,191],[.28,49,242],[1.2,68,278],[2.2,53,235],[3.1,77,185+rest*2]);
  return { hip,neck,head,shoulders,knees,feet,hand,glove,
    elbows:[elbow(shoulders[0],hand,arm,74),elbow(shoulders[1],glove,offset(shoulders[1],-14,53),69)],
    toes:[-.56*follow,.51*lift], torso:.93-.13*lift-.09*drive+.1*open,
    turn:-.23*lift+.61*open+.26*follow, headTilt:.05-.09*lift+.21*follow,
    gloveTilt:-.45+.67*open };
}
