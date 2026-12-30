import {
  FIELD, PITCH_TYPES, fenceCrossing, isBarrel, pitchFlightTime, simulateBattedBall,
  type PitchTypeId, type PlayResult,
} from '../../shared/baseball-physics';
import { flightPoint, groundPoint } from '../../shared/field-defense';
import { withRunners } from '../../shared/relay';
import { opponentHand, runnerNumbers, runningSpeeds } from './lineup';
import type { Appearance, MatchState } from './match-rules';

/** One fair ball needs a few scalar initial conditions, not hundreds of
 * trajectory samples. This optional data is independent of score recovery. */
export interface ReplayRecord {
  venue?:PlayResult['venue'];
  pitch:PitchTypeId;
  speed:number;
  windup:number;
  timing:number;
  pitchX:number; pitchY:number;
  aimX:number; aimY:number;
  exit:number; elevation:number; spray:number; spin:number;
  pickup?:number;
  margin?:number;
  roll?:number;
}

export function recordPlay(play:PlayResult):ReplayRecord|undefined {
  const d=play.delivery;
  if(!d || play.backspin===undefined || !play.trajectory) return undefined;
  return {
    venue:play.venue,pitch:d.pitch.id,speed:d.speed,windup:d.windupMs,timing:d.timingMs,
    pitchX:d.actual.x,pitchY:d.actual.y,aimX:d.aim.x,aimY:d.aim.y,
    exit:play.exitVelocityKmh,elevation:play.launchAngleDeg,spray:play.sprayAngleDeg,
    spin:play.backspin,margin:play.fielding?.margin,pickup:play.fielding?.point.t,roll:play.fielding?.rollEnd,
  };
}

const inRange=(n:number,lo:number,hi:number)=>Number.isFinite(n) && n>=lo && n<=hi;
export function validReplay(r:ReplayRecord) {
  return !!r && typeof r.pitch==='string' && Object.hasOwn(PITCH_TYPES,r.pitch)
    && (r.venue===undefined || r.venue==='school' || r.venue==='night' || r.venue==='koshien')
    && inRange(r.speed,60,180) && inRange(r.windup,500,2000) && inRange(r.timing,-240,240)
    && [r.pitchX,r.pitchY,r.aimX,r.aimY].every(n=>inRange(n,-2.5,2.5))
    && inRange(r.exit,1,240) && inRange(r.elevation,-40,89) && inRange(r.spray,-45,45)
    && inRange(r.spin,0,1.6) && (r.pickup===undefined || inRange(r.pickup,.01,15))
    && (r.margin===undefined || inRange(r.margin,-200,200))
    && (r.roll===undefined || inRange(r.roll,0,FIELD.FENCE_CENTER));
}

/** Rebuild the exact path without invoking the CPU, score logic or random
 * number generator. A manual catch uses the user's original pickup time. */
export function restorePlay(before:MatchState,a:Appearance):PlayResult|undefined {
  const r=a.replay;
  if(!r || !a.battedType || !validReplay(r) || a.outcome==='strikeout' || a.outcome==='walk') return;
  const batting=before.half===before.options.userSide;
  const numbers=runnerNumbers(before);
  const batter=before.teams[before.half].next;
  const view=batting ? 'box' : 'mound';
  let trajectory=simulateBattedBall(r.exit,r.elevation,r.spin);
  // Old saves predate the school boundary and always used 118/92 m.
  const venue=r.venue ?? 'night';
  const crossing=fenceCrossing(trajectory,r.spray,venue);
  if(crossing && a.outcome!=='homerun') {
    trajectory={...trajectory,distance:crossing.d,hangTime:crossing.t,
      path:[...trajectory.path.filter(p=>p.t<crossing.t),crossing]};
  }
  const play:PlayResult={
    venue,outcome:a.outcome,battedType:a.battedType,distance:a.distance,trajectory,
    backspin:r.spin,exitVelocityKmh:r.exit,launchAngleDeg:r.elevation,sprayAngleDeg:r.spray,
    hangTime:trajectory.hangTime,barrel:isBarrel(r.exit,r.elevation),
    runnerSpeeds:runningSpeeds(before),
    delivery:{
      view,speed:r.speed,pitch:PITCH_TYPES[r.pitch],jersey:numbers[0],
      actual:{x:r.pitchX,y:r.pitchY},aim:{x:r.aimX,y:r.aimY},
      windupMs:r.windup,flightMs:pitchFlightTime(r.speed)*1000,timingMs:r.timing,
      hands:batting ? {pitcher:'right',batter:before.options.batter ?? 'right'}
        : {pitcher:before.options.pitcher ?? 'right',batter:opponentHand(batter)},
    },
  };
  if(r.pickup!==undefined && a.fielder!==undefined) {
    const point=r.roll===undefined ? flightPoint(trajectory,r.pickup) :
      groundPoint(trajectory,r.roll,r.pickup);
    play.fielding={point,index:a.fielder,margin:r.margin ?? 0,rollEnd:r.roll};
    if (play.outcome==='out') play.hangTime=Math.min(point.t,trajectory.hangTime);
  } else if (play.outcome==='out') return;
  return withRunners(play,before.bases,before.outs,true,numbers);
}
