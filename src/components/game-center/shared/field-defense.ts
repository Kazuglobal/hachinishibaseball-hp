import type { BattedBallTrajectory, PlayResult } from './baseball-physics';

export const BASE_PATH = 27.43;
const corner=BASE_PATH/Math.SQRT2;
export const BAGS=[{x:0,z:0},{x:corner,z:corner},{x:0,z:2*corner},{x:-corner,z:corner},{x:0,z:0}];
export const RUN = {speed:7.92,ramp:1.25,lead:2.15,break:.08,box:.15};
export function arrivalTime(batter:boolean,speed:number=RUN.speed) {
  return (batter ? RUN.box : RUN.break)+RUN.ramp/2+(BASE_PATH-(batter ? 0 : RUN.lead))/speed;
}

export type TravelPoint = BattedBallTrajectory['path'][number];
type Defender = { position: string; x: number; z: number; reaction: number; speed: number };
export const DEFENSE: readonly Defender[] = [
  {position:'投手',   x:0,   z:16.9, reaction:.36, speed:6.6},
  {position:'一塁手', x:21,  z:23,   reaction:.20, speed:7.2},
  {position:'二塁手', x:11,  z:33,   reaction:.18, speed:7.6},
  {position:'遊撃手', x:-12, z:33,   reaction:.18, speed:7.8},
  {position:'三塁手', x:-21, z:23,   reaction:.20, speed:7.2},
  {position:'左翼手', x:-43, z:69,   reaction:.29, speed:7.6},
  {position:'中堅手', x:0,   z:86,   reaction:.24, speed:8.1},
  {position:'右翼手', x:43,  z:69,   reaction:.29, speed:7.6},
  {position:'捕手',   x:0,   z:-1,   reaction:.45, speed:5.8},
];

export interface FieldingRoute {
  index: number;
  point: TravelPoint;
  /** Positive if the play is inside a defender's movement envelope. */
  margin: number;
  rollEnd?: number;
}

/** Use the same release-to-landing samples for catches, live play and replay. */
export function flightPoint(traj: BattedBallTrajectory, time: number): TravelPoint {
  const points = traj.path;
  if (time <= 0) return points[0];
  if (time >= traj.hangTime) return points[points.length - 1];
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].t > time) hi = mid;
    else lo = mid;
  }
  const a = points[lo], b = points[hi];
  const f = (time - a.t) / (b.t - a.t);
  return { d: a.d+(b.d-a.d)*f, h: a.h+(b.h-a.h)*f, t:time };
}

/** Three diminishing bounces. Horizontal speed decreases continuously on the dirt. */
export function groundPoint(traj: BattedBallTrajectory, end: number, time: number): TravelPoint {
  if (time <= traj.hangTime) return flightPoint(traj,time);
  const f = Math.min(1, (time - traj.hangTime) / 3.1);
  return {
    t:time, d:traj.distance + (end - traj.distance)*f*(2-f),
    h:Math.abs(Math.sin(f*Math.PI*4)) * (1-f)**3 * .92,
  };
}

export function reachAfter(fielder: Defender, time: number) {
  const t = Math.max(0,time-fielder.reaction);
  // Accelerate for the first six tenths of a second, then hold sprint speed.
  return fielder.speed * (t < .6 ? t*t/1.2 : t-.3);
}

export function ballWorld(distance: number, degrees: number) {
  const angle = degrees * Math.PI / 180;
  return {x:distance*Math.sin(angle),z:distance*Math.cos(angle)};
}

export interface RelayLeg {
  origin:{x:number;z:number};
  bag:1|2;
  catcher:number;
  start:number;
  arrive:number;
  carry:boolean;
}

/** The runner, covering fielder and ball share a clock. On a short flip the
 * infielder waits for the receiver instead of lobbing a slow, high throw. */
export function throwTo(origin:{x:number;z:number},pickup:number,bag:1|2,catcher:number,turn=false,carry=false):RelayLeg {
  const receiver=DEFENSE[catcher],dest=BAGS[bag];
  const gap=Math.hypot(dest.x-receiver.x,dest.z-receiver.z);
  const ready=receiver.reaction+.30+gap/receiver.speed;
  const metres=Math.hypot(dest.x-origin.x,dest.z-origin.z);
  const duration=metres/(carry ? 6.95 : Math.min(32,14+metres*.75));
  const start=Math.max(pickup+(carry ? .07 : turn ? .26 : .43),carry ? 0 : ready-duration);
  return {origin,bag,catcher,start,arrive:start+duration,carry};
}

export function firstBasePlay(index:number, origin:{x:number;z:number}, pickup:number) {
  const self=index===1 && Math.hypot(origin.x-corner,origin.z-corner)<8;
  return throwTo(origin,pickup,1,index===1 && !self ? 0 : 1,false,self);
}

/** Track the descending flight through glove height. On grounders find the
 * fielding opportunity on the actual bounce path before a batter can reach first. */
export function readDefense(traj: BattedBallTrajectory, spray: number, rolled?: number, batterSpeed?:number): FieldingRoute {
  let best: FieldingRoute | undefined;
  function tryAt(point: TravelPoint) {
    const p = ballWorld(point.d,spray);
    for (let i=0; i<DEFENSE.length; i++) {
      const f = DEFENSE[i];
      const gap = Math.hypot(p.x-f.x,p.z-f.z);
      const reach = reachAfter(f,point.t);
      // A distant outfielder can stop a grounder but cannot get the force at first in time.
      const room = reach + 1.35 - gap;
      const margin = rolled === undefined ? room :
        Math.min(room,(arrivalTime(true,batterSpeed)-.025-firstBasePlay(i,p,point.t).arrive)*7);
      if (!best || margin > best.margin) best = {index:i,point,margin,rollEnd:rolled};
    }
  }
  if (rolled !== undefined) {
    for(let t=.26; t<=Math.min(3.5,traj.hangTime+3.1); t+=.045) {
      const p = groundPoint(traj,rolled,t);
      if (p.h <= 1.6) tryAt(p);
    }
  } else {
    let i=traj.path.length-1;
    const catchHeight = Math.min(1.65, traj.apex * .82);
    while(i>1 && traj.path[i-1].h<catchHeight) i--;
    const a=traj.path[i-1], b=traj.path[i];
    const t = a.t + (b.t-a.t) * (a.h-catchHeight) / Math.max(.0001,a.h-b.h);
    tryAt(flightPoint(traj,Math.max(0,t)));
  }
  return best ?? {index:0,point:traj.path.at(-1)!,margin:-100};
}

export function fieldingHitChance(base: number, route: FieldingRoute) {
  // A ball in a gap must fall. A deep fly with a waiting fielder is a routine play.
  if (route.margin < 0) return 1;
  const difficulty = Math.exp(-route.margin / 4.4);
  return Math.min(.97, base * (.13 + .87*difficulty) + .17*difficulty);
}

export function travelTime(play: PlayResult) {
  if (play.outcome === 'out' && play.fielding) return play.fielding.point.t;
  return (play.trajectory?.hangTime ?? 0) + (play.fielding?.rollEnd !== undefined ? 3.1 : 0);
}

export function travelAt(play: PlayResult, fraction: number): TravelPoint {
  const time = travelTime(play)*Math.max(0,Math.min(1,fraction));
  const traj=play.trajectory;
  if (!traj) return {d:0,h:0,t:0};
  return play.fielding?.rollEnd !== undefined
    ? groundPoint(traj,play.fielding.rollEnd,time) : flightPoint(traj,time);
}
