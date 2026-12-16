import { clamp, FIELD, PitchType, ZonePoint } from '../../shared/baseball-physics';

/** 端から端までの時間。フレーム数ではなく実際に経過したミリ秒で進める。 */
export const POWER_SWEEP_MS = 690;
export const SET_MS = 180;
export const WINDUP_MS = 280;
export const SWING_MS = 135;

export function controlSweepMs(power: number, stamina: number): number {
  return 760 - power * 2.8 - (100 - stamina) * 0.85;
}

export function meterAt(elapsedMs: number, sweepMs: number): number {
  const phase = (Math.max(0, elapsedMs) / sweepMs) % 2;
  return 100 * (1 - Math.abs(1 - phase));
}

/** 右投手。中心から左側で止めると左高め、右側だと右低めへ。
 *  同じミスから次の一球を修正できるよう、着弾方向は抽選しない。
 */
export function resolveRelease(
  pitch: PitchType, aim: ZonePoint, power: number, control: number, stamina: number,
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
      x: clamp(aim.x + deviation, -2.3, 2.3),
      y: clamp(aim.y - deviation * 0.55, -2.3, 2.3),
    },
  };
}

export function missCm(aim: ZonePoint, actual: ZonePoint): number {
  return Math.round(50 * Math.hypot(
    (aim.x - actual.x) * FIELD.ZONE_WIDTH,
    (aim.y - actual.y) * (FIELD.ZONE_TOP - FIELD.ZONE_BOTTOM),
  ));
}
