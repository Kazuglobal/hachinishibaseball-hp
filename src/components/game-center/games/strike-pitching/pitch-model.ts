import { breakOffsetAt, clamp, FIELD, PitchType, ZonePoint } from '../../shared/baseball-physics';
import { handSign, type Hand } from '../../shared/handedness';

/** 端から端までの時間。フレーム数ではなく実際に経過したミリ秒で進める。 */
export const POWER_SWEEP_MS = 690;
export const SET_MS = 180;
export const WINDUP_MS = 560;
export const SWING_MS = 135;

/** Kept in sync with the palm illustration and the pitch camera fit. */
export const PITCHER_ART_SCALE = 2.29;
export const PITCHER_CAMERA_FIT = .625;
export const PITCHER_HAND_BALL_RADIUS = 3.8;

/** Visual-only perspective interpolation; position, flight and scoring are unchanged. */
export function pitchDisplayRadius(progress:number,canvasHeight:number,plateRadius:number):number {
  const inHand = PITCHER_HAND_BALL_RADIUS*PITCHER_ART_SCALE*PITCHER_CAMERA_FIT*canvasHeight/360;
  const far = Math.max(.1,plateRadius), near=Math.max(.1,inHand);
  const t=clamp(progress,0,1);
  return 1/((1-t)/near+t/far);
}

export function controlSweepMs(power: number, stamina: number): number {
  return 760 - power * 2.8 - (100 - stamina) * 0.85;
}

export function meterAt(elapsedMs: number, sweepMs: number): number {
  const phase = (Math.max(0, elapsedMs) / sweepMs) % 2;
  return 100 * (1 - Math.abs(1 - phase));
}

/** 腕の振りに沿って左右の外れ方だけを反転する。狙ったコースと縦方向は投手目線のまま。 */
export function resolveRelease(
  pitch: PitchType, aim: ZonePoint, power: number, control: number, stamina: number, hand: Hand = 'right',
): { actual: ZonePoint; speed: number } {
  const fatigue = 1 - stamina / 100;
  const [lo, hi] = pitch.speedKmh;
  const speed = Math.round(lo + (hi - lo) * power / 100 - fatigue * 8);
  const error = (control - 50) / 50;
  const deviation = error * (0.72 + 0.72 * Math.abs(error)) *
    (1 + Math.max(0, power - 70) / 100) * (1 + fatigue * 0.55);
  return {
    speed,
    actual: {
      x: clamp(aim.x + deviation * handSign(hand), -2.3, 2.3),
      y: clamp(aim.y - deviation * 0.55, -2.3, 2.3),
    },
  };
}

/** リリースは投手板の1.5m前・高さ1.85m。左腕でも同じ着弾点に収束する。 */
export function pitchLanePosition(
  pitch: PitchType, target: ZonePoint, progress: number, flightSeconds: number, hand: Hand,
): ZonePoint {
  const p = clamp(progress, 0, 1.2);
  const side = handSign(hand), startX = -.35 * side, startY = 1.85;
  const bend = breakOffsetAt(pitch, Math.min(1, p));
  const gravityArc = (9.81 / 2) * flightSeconds * flightSeconds * p * (1 - p);
  return {
    x: startX + (target.x - startX) * p + bend.x * side,
    y: startY + (target.y - startY) * p + bend.y + gravityArc,
  };
}

/** 打球物理の向きは従来の右打ち基準。引っ張った側だけ入れ替える。 */
export function battedSprayRadians(sprayAngleDeg: number, hand: Hand): number {
  return -sprayAngleDeg * handSign(hand) * Math.PI / 180;
}

export function missCm(aim: ZonePoint, actual: ZonePoint): number {
  return Math.round(50 * Math.hypot(
    (aim.x - actual.x) * FIELD.ZONE_WIDTH,
    (aim.y - actual.y) * (FIELD.ZONE_TOP - FIELD.ZONE_BOTTOM),
  ));
}
