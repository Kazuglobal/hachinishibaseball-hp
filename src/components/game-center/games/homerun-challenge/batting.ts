import {
  PITCH_TYPES, type PitchTypeId, type ZonePoint, rollPitchSpeed,
  clamp, type BattedBallTrajectory, type ContactInput, computeContact, lerp,
} from '../../shared/baseball-physics';
import { handSign, type Hand } from '../../shared/handedness';

const deliveryEase = (from:number,to:number,phase:number) => {
  const f=clamp((phase-from)/(to-from),0,1);
  return f*f*(3-2*f);
};
/** Visual root only. The left shoe arrives first, then the hips move
 * through it. Ball release remains on the existing world-space plane. */
export const FRONT_PLANT_PHASE=.80;
export function moundDeliveryDepth(phase:number,rubberToRelease:number):number {
  // The root used to stop before the ball left the hand and restart after
  // release. One forward pass crosses the unchanged release plane in motion.
  const start=.36, follow=1.30;
  const drive=deliveryEase(start,follow,phase)/deliveryEase(start,follow,1);
  return rubberToRelease*(1-drive* (1-deliveryEase(1.44,1.98,phase)));
}
export function moundPivotLock(phase:number):number {
  return 1-deliveryEase(.905,1.05,phase);
}
export function moundFrontLock(phase:number):number {
  return deliveryEase(.775,FRONT_PLANT_PHASE,phase)*(1-deliveryEase(1.57,1.77,phase));
}

export const BATTING = {
  appearances: 5, swingLagMs: 130, presentationMs: 265,
  firstWindupMs: 1180, firstSpeedKmh: 132,
  // 狙いを定める余裕を持たせる。ボールが手から離れてからのみ補助する。
  guideDelayMs: 68, buttonAssist: 0.88, tapAssist: 0.37,
} as const;

// 打席ごとに系列を分ける。パーティクル・音や前の打席の長さが次の打席を変えない。
export function randomStream(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** 打席とカウントを踏まえた配球。初球だけど真ん中の直球で練習できる。 */
export function choosePitch(atBat: number, b: number, s: number, random: () => number) {
  if (atBat === 1 && b === 0 && s === 0) {
    return { pitch: PITCH_TYPES.fastball, location: { x: 0, y: 0 },
      windupMs: BATTING.firstWindupMs, speedKmh: BATTING.firstSpeedKmh };
  }
  const difficulty = (atBat - 1) / (BATTING.appearances - 1);
// 追い込んだら変化球中心、ボール先行ならストレート中心
  const ahead = s >= 2 && b <= 1;
  const behind = b >= 2 && s <= 1;

  const pool: PitchTypeId[] = ahead
    ? ['slider', 'forkball', 'curve', 'changeup', 'slider', 'fastball']
    : behind
      ? ['fastball', 'fastball', 'shoot', 'slider']
      : ['fastball', 'fastball', 'slider', 'curve', 'changeup', 'forkball', 'shoot'];

  const pitch = PITCH_TYPES[pool[Math.floor(random() * pool.length)]];

  // コース: 追い込んだらボール球で誘う、ボール先行なら甘めに
  let location: ZonePoint;
  if (ahead && random() < 0.55) {
    // 誘い球（ゾーンのすぐ外）
    const edge = 1.05 + random() * 0.45;
    location = random() < 0.5
      ? { x: (random() < 0.5 ? -1 : 1) * edge, y: (random() - 0.5) * 1.6 }
      : { x: (random() - 0.5) * 1.6, y: (random() < 0.5 ? -1 : 1) * edge };
  } else if (behind) {
    // ストライクを取りにいく（甘め）
    location = { x: (random() - 0.5) * 1.0, y: (random() - 0.5) * 1.0 };
  } else {
    // 通常: 後半ほどコーナーを突く
    const spread = 0.6 + difficulty * 0.7;
    location = { x: (random() - 0.5) * 2 * spread, y: (random() - 0.5) * 2 * spread };
  }
  return { pitch, location, windupMs: 825 + random() * 350, speedKmh: rollPitchSpeed(pitch, 1, random) };
}

/** 実時間とは別に、中継用の時間を計算。短い打球は最後の転がりまで見せる。 */
export function flightClock(elapsedMs: number, trajectory: BattedBallTrajectory) {
  const hang = trajectory.hangTime;
  const duration = clamp(0.6 + hang * 0.49, 1.25, 3.8);
  const fraction = clamp((elapsedMs - BATTING.presentationMs) / (duration * 1000), 0, 1);
  return { fraction, time: hang * fraction };
}

/** 30Hzの物理サンプル間を描画時刻に合わせて補間する。 */
export function flightPoint(traj: BattedBallTrajectory, time: number) {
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
  return { d: lerp(a.d, b.d, f), h: lerp(a.h, b.h, f), t: time };
}

/** Release and break mirror for the thrower; the selected target stays in world coordinates. */
export function pitchFlightX(rightRelease: number, target: number, rightBreak: number,
  progress: number, pitcher: Hand) {
  const sign=handSign(pitcher);
  const release=rightRelease*sign;
  return release+(target-release)*progress-rightBreak*sign;
}

/** Evaluate the swing from the batter's side, then restore world-space spray. */
export function contactForBatter(input: ContactInput, batter: Hand, random: () => number) {
  if (batter === 'right') return computeContact(input,random);
  const contact=computeContact({...input,horizontalMissCm:-(input.horizontalMissCm ?? 0)},random);
  return {...contact,sprayAngleDeg:contact.sprayAngleDeg ? -contact.sprayAngleDeg : 0};
}
