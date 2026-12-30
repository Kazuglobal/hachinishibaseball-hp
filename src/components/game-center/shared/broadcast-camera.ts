import { clamp, fenceDistanceAt, lerp, type PlayResult } from './baseball-physics';
import { BAGS, relayLegs, sequenceFrame } from './relay';
import { ballWorld, DEFENSE, reachAfter } from './field-defense';

export function sprayLabel(angle: number) {
  if (Math.abs(angle) < 9) return '中堅';
  if (angle < 0) return angle < -28 ? '左翼' : '左中間';
  return angle > 28 ? '右翼' : '右中間';
}

// A fixed view must fit both the batter's feet and the top of a high popup.
// Compute the framing once per play so reduced-motion playback never pans.
const angles = new WeakMap<PlayResult,number>();
function highAngle(play:PlayResult,depth:number,height:number) {
  const saved=angles.get(play);
  if (saved!==undefined) return saved;
  const cos=Math.cos(play.sprayAngleDeg*Math.PI/180);
  let top=0;
  for(const p of play.trajectory?.path ?? []) top=Math.max(top,(p.h-height)/(depth+p.d*cos));
  angles.set(play,top);
  return top;
}

export function flightView(play: PlayResult, progress: number, w: number, h: number, reduced = false) {
  const f = clamp(progress,0,1);
  const action = sequenceFrame(play,f);
  const {point,target,altitude}=action;
  const end = ballWorld(play.distance,play.sprayAngleDeg);
  // A high camera behind the plate. Optical zoom follows the carry, not the frame count.
  const rise = reduced ? 0 : f * f * (3-2*f);
  const ground = !reduced && play.battedType === 'ground';
  const depth = reduced ? 70 : 38;
  const height = reduced ? 39 : ground ? 28 : 20;
  const top = reduced ? highAngle(play,depth,height) : 0;
  // Look down on the diamond and tighten on the receiver as the throw arrives.
  const lens = ground ? h*(1.4+2.22*rise) : reduced ? h*Math.min(1.01,.677/(height/depth+top)) : h*Math.min(
    1.04 + rise*clamp(play.distance/82,.48,1.5),
    (.61 - .07*rise)*(depth+target.z)/height,
  );
  const tracking = reduced ? end : target;
  // Offset the tracking camera towards the line. Even a drive to dead
  // centre has a readable arc on screen, instead of a single vertical line.
  // In the stadium, keep the lens above the press seats instead of
  // tracking through the exterior wall on a drive down the foul line.
  const travel = play.venue==='school' ? 33 : 6;
  const offset = reduced ? 0 : ground ? -5 : (play.sprayAngleDeg < 0 ? -1 : 1) * (8 + rise*travel);
  const lead = (tracking.x - offset) / (depth + tracking.z);
  const x0 = w*.5 - lead*lens*(ground ? .87+.087*rise : reduced ? .54 : .64 + .33*rise);
  const scale = lens/(depth + target.z);
  const horizon = ground ?
    h*(.76 - .16*rise) - Math.min(height*scale, (height-altitude)*scale+h*.31) :
    reduced ? Math.max(h*.323,h*.235+top*lens) :
    Math.max(h*(.295 + .07*rise), h*.235 - (height-altitude)*scale);
  const project = (x:number,z:number,y=0) => {
    const k = lens / Math.max(1,depth+z);
    return {x:x0+(x-offset)*k, y:horizon+(height-y)*k,scale:k};
  };
  const radial = (distance:number,angle:number,altitude=0) => {
    const p=ballWorld(distance,angle);
    return project(p.x,p.z,altitude);
  };
  return {depth,height,offset,lens,x0,action,point,project,radial,ball:project(target.x,target.z,altitude),horizon,lead};
}

export function fielderRoute(index:number, play:PlayResult, time:number) {
  const defender = DEFENSE[index];
  const out = play.outcome === 'out';
  const route = play.fielding;
  const goal = out && route ? route.point.d : Math.min(play.distance, fenceDistanceAt(play.sprayAngleDeg,play.venue)-1.6);
  const target = ballWorld(goal,play.sprayAngleDeg);
  const relay = relayLegs(play);
  const covering = relay.find(pass => pass.catcher===index);
  const primary = index === route?.index;
  if (primary && out && route && time > route.point.t) {
    const release=relay[0]?.start ?? route.point.t+.27;
    const support=covering && time>=release ? covering : null;
    const f=support ? clamp((time-release)/(support.arrive-release),0,1) : 0;
    const to = support ? BAGS[support.bag] : target;
    const dx=to.x-target.x,dz=to.z-target.z;
    const moving=f>0 && f<1;
    return {x:lerp(target.x,to.x,f),z:lerp(target.z,to.z,f),moving,dx,dz,
      distance:reachAfter(defender,route.point.t) + f*Math.hypot(dx,dz),
      reach:moving ? 0 : clamp(1-(time-route.point.t)*2.7,0,1)};
  }
  if (covering && !primary) {
    const bag=BAGS[covering.bag],dx=bag.x-defender.x,dz=bag.z-defender.z;
    const gap=Math.hypot(dx,dz);
    const distance=Math.min(gap,reachAfter(defender,time));
    const f=distance/(gap || 1);
    return {x:lerp(defender.x,bag.x,f),z:lerp(defender.z,bag.z,f),distance,dx,dz,
      moving:f>0 && f<1,reach:clamp(1-Math.abs(time-covering.arrive)*2,0,1)};
  }
  const dx = target.x - defender.x;
  const dz = target.z - defender.z;
  const gap = Math.hypot(dx,dz);
  const backup = index >= 5 && index <= 7;
  // On an out the glove covers the final arm's length. On hits a defender either
  // arrives late or heads for the relay, leaving the ball visibly free.
  const limit = out && primary ? gap :
    Math.min(Math.max(0,gap-2.5), primary || backup ? 29 : 4.5);
  const distance = Math.min(limit,reachAfter(defender,time)+(primary && out && route ? 1.35*clamp((time-route.point.t+.21)/.21,0,1) : 0));
  const moving = distance > 0 && distance < limit;
  const k = distance / (gap || 1);
  const reach = primary && out && route ? clamp((time-route.point.t+.39)/.34,0,1) : 0;
  const x = lerp(defender.x,target.x,k), z = lerp(defender.z,target.z,k);
  return {x,z,distance,reach,moving,dx,dz};
}
