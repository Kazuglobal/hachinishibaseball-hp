import { FIELD, clamp, lerp, type PlayResult } from './baseball-physics';
import { BAGS, RUN, arrivalTime, ballWorld, firstBasePlay, throwTo, travelAt, travelTime, type RelayLeg } from './field-defense';

export { BAGS };

function turnTwo(play:PlayResult) {
  const route=play.fielding!;
  const origin=ballWorld(route.point.d,play.sprayAngleDeg);
  const first=throwTo(origin,route.point.t,2,route.index===2 ? 3 : 2);
  const second=throwTo(BAGS[2],first.arrive,1,route.index===1 ? 0 : 1,true);
  return [first,second] as const;
}

export function doublePlayChance(play:PlayResult) {
  const route=play.fielding;
  if (!route || play.outcome!=='out' || play.battedType!=='ground' || route.index<1 ||
    route.index>4 || route.margin<=1.4 || route.point.t>=1.85) return false;
  const [a,b]=turnTwo(play);
  return a.arrive<arrivalTime(false,play.runnerSpeeds?.[1])-.025 && b.arrive<arrivalTime(true,play.runnerSpeeds?.[0])-.025;
}

/** Commit the base occupancy before a play. A replay uses this snapshot
 * rather than the score of the following at-bat. */
export function withRunners(play:PlayResult, bases:readonly unknown[], outs:number, match:boolean,
  runnerNumbers?:readonly number[]):PlayResult {
  return {...play, runnerNumbers, basesBefore:bases.map(Boolean), outsBefore:outs,
    doublePlay:match && !!bases[0] && outs<2 && doublePlayChance(play)};
}

const relays=new WeakMap<PlayResult,RelayLeg[]>();
export function relayLegs(play:PlayResult):readonly RelayLeg[] {
  const saved=relays.get(play);
  if(saved) return saved;
  const legs:RelayLeg[]=[];
  const route=play.fielding;
  if (play.battedType==='ground' && play.outcome==='out' && route) {
    if (play.doublePlay) legs.push(...turnTwo(play));
    else legs.push(firstBasePlay(route.index,ballWorld(route.point.d,play.sprayAngleDeg),route.point.t));
  }
  relays.set(play,legs);
  return legs;
}

export function sequenceDuration(play:PlayResult) {
  return relayLegs(play).at(-1)?.arrive ?? travelTime(play);
}

/** Count receptions, excluding a fielder carrying the ball to the bag.
 * Sampling by time avoids repeating the sound on redraw, pause or resize. */
export function gloveCount(play:PlayResult, progress:number) {
  if (play.outcome!=='out' || !play.fielding) return 0;
  const time=sequenceDuration(play)*progress;
  let count=time>=play.fielding.point.t ? 1 : 0;
  for (const pass of relayLegs(play)) {
    if (!pass.carry && time>=pass.arrive) count++;
  }
  return count;
}

export function sequenceAfterCut(play:PlayResult,cut:number,fraction:number) {
  const start=Math.min(.85,cut/Math.max(.001,sequenceDuration(play)));
  return start+(1-start)*clamp(fraction,0,1);
}

export function sequenceFrame(play:PlayResult,progress:number) {
  const end=sequenceDuration(play);
  const time=clamp(progress,0,1)*end;
  const flight=travelTime(play);
  const point=travelAt(play,clamp(time/Math.max(.001,flight),0,1));
  const legs=relayLegs(play);
  const leg=time<flight ? undefined : legs.find(pass=>pass.arrive>=time);
  if (!leg) return {
    time,point,target:ballWorld(point.d,play.sprayAngleDeg),altitude:point.h,leg,thrown:false,transfer:0,
  };
  const dest=BAGS[leg.bag];
  const f=clamp((time-leg.start)/Math.max(.01,leg.arrive-leg.start),0,1);
  const previous=leg===legs[0] ? flight : legs[0].arrive;
  const transfer=clamp((time-previous)/(leg.start-previous),0,1);
  const initial=previous===flight ? point.h : 1.25;
  // Release at shoulder height. Gravity bends the throw towards a waist-high glove.
  const altitude=leg.carry ? 1 : lerp(initial,1.6,transfer)-.35*f+
    4.905*(leg.arrive-leg.start)**2 * f*(1-f);
  const target={x:lerp(leg.origin.x,dest.x,f),z:lerp(leg.origin.z,dest.z,f)};
  return {time,point,target,altitude,leg,thrown:!leg.carry && f>0 && f<1,transfer};
}

/** A fast runner can challenge the relay on a ball hit a few metres shallower. */
export function canTakeExtra(hit:'single'|'double',start:number,distance:number,outs:number,speed:number=RUN.speed) {
  const reach=distance+(speed-RUN.speed)*12;
  if (hit==='double') return start===1 && (outs===2 || reach>=95);
  return start===2 ? reach>=72 || outs===2 : start===1 && reach>=78 && outs===2;
}

/** Runner starts are indexed by bag. The hitter breaks from home after contact. */
export function runnerRoute(play:PlayResult,start:number,clock:number) {
  const out=play.outcome==='out';
  const fly=play.battedType!=='ground';
  const lead=start===0 ? 0 : RUN.lead;
  const t=Math.max(0,clock-(start===0 ? RUN.box : RUN.break));
  const speed=play.runnerSpeeds?.[start] ?? RUN.speed;
  const accelerate=RUN.ramp;
  const run=speed*(t<=accelerate ? t*t/(2*accelerate) : t-accelerate/2);
  const forced=start>0 && play.basesBefore?.slice(0,start).every(Boolean);
  const retreating=start!==0 && out && (fly || (!forced && !play.doublePlay)) && (play.outsBefore ?? 0)<2;
  const tag=retreating ? clamp((travelTime(play)-clock)/.9,0,1) : 1;
  const held=start===0 && fly && out;
  const extra=(play.outcome==='single' || play.outcome==='double') &&
    canTakeExtra(play.outcome,start,play.distance,play.outsBefore ?? 0,speed);
  const advance = out ? 1 : play.outcome==='single' ? (extra ? 2 : 1) :
    play.outcome==='double' ? (extra ? 3 : 2) : play.outcome==='triple' ? 3 : 4;
  const limit=held ? .76 : Math.min(4-start,advance);
  const turns=play.doublePlay && start===1;
  const retired=turns && clock>relayLegs(play)[0].arrive;
  const distance=retreating ? (lead+Math.min(1.4,run*.16))*tag :
    Math.min(limit*FIELD.BASE_PATH,lead+run);
  const n=Math.min(3-start,Math.floor(distance/FIELD.BASE_PATH));
  const from=BAGS[start+n],to=BAGS[start+n+1];
  const f=clamp(distance/FIELD.BASE_PATH-n,0,1);
  const reverse=retreating && tag<1;
  const moving=reverse ? tag>.02 : t>0 && distance<limit*FIELD.BASE_PATH && (!retreating || run<8.75);
  const k=reverse?-1:1;
  return {
    x:lerp(from.x,to.x,f),z:lerp(from.z,to.z,f),distance,moving,reach:0,retired,
    dx:k*(to.x-from.x),dz:k*(to.z-from.z),
  };
}
