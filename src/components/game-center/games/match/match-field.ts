import { BATTED_BALL_LABEL, type PlayResult } from '../../shared/baseball-physics';
import { ballWorld, DEFENSE, flightPoint } from '../../shared/field-defense';
import { CATCH, limitOutfield } from '../catch-fly/catch-dynamics';

/** Translate the actual pitcher's batted ball to the outfielder camera. No
 * reroll of flight, speed or destination when changing control. */
export function playableFly(play:PlayResult) {
  const traj=play.trajectory;
  if (!traj || !play.fielding || !play.battedType || play.battedType==='ground'
    || play.outcome==='homerun' || play.outcome==='foul' || traj.distance < 50 || traj.hangTime < 1.55) return null;
  const index=play.fielding.index;
  if (index<5 || index>7) return null;
  const defender=DEFENSE[index];
  const spray=-play.sprayAngleDeg;
  const meetTime=play.fielding.point.t;
  const meet=ballWorld(play.fielding.point.d,spray);
  const target=limitOutfield(meet.x,meet.z,CATCH.fenceMargin,play.venue);
  if (Math.hypot(meet.x-target.x,meet.z-target.z)>.15) return null;
  const start={x:-defender.x,z:defender.z};
  const gap=Math.hypot(meet.x-start.x,meet.z-start.z);
  if (gap>CATCH.speed*(meetTime-.74) || gap<.75) return null;
  return {
    index, start, path:traj.path, ev:play.exitVelocityKmh, angle:play.launchAngleDeg, distance:traj.distance,
    spray:spray*Math.PI/180, hangTime:traj.hangTime, meetTime, meet, gap,
    label:BATTED_BALL_LABEL[play.battedType], wind:0,dir:0,ax:0,az:0,
  };
}

export type PlayableFly=NonNullable<ReturnType<typeof playableFly>>;

export function fieldedPlay(play:PlayResult, caught:boolean, time:number):PlayResult {
  const traj=play.trajectory!;
  if (!caught) {
    // A ball that gets through to the wall can go for extra bases.
    const outcome=play.outcome==='out' ? (traj.distance>=94 ? 'double' : 'single') : play.outcome;
    return {...play,outcome,distance:Math.round(traj.distance),hangTime:traj.hangTime};
  }
  const point=flightPoint(traj,time);
  return {...play,outcome:'out',distance:Math.round(point.d),hangTime:time,fielding:{...play.fielding!,point}};
}
