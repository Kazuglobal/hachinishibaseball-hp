import type { Venue } from '../../shared/game-settings';
import { clamp, fenceDistanceAt, simulateBattedBall } from '../../shared/baseball-physics';

export const CATCH = {
  speed: 8, acceleration: 22, jumpTime: .62, diveTime: .75,
  reveal: .24, fenceMargin: .65, step: 1 / 120
} as const;

export function limitOutfield(x: number, z: number, margin: number = CATCH.fenceMargin, venue?: Venue) {
  x = clamp(x, -48, 48);
  z = Math.max(49, z);
  const radius = fenceDistanceAt(Math.atan2(x, z) * 180 / Math.PI,venue) - margin;
  const k = Math.min(1, radius / Math.hypot(x, z));
  return { x: x * k, z: z * k };
}

export function runVelocity(dx: number, dz: number, vx: number, vz: number, dt: number, toPoint: boolean) {
  const len = Math.hypot(dx, dz);
  // Match speed to the braking distance; limit acceleration in vector space.
  const max = toPoint ? Math.min(CATCH.speed, Math.sqrt(2 * CATCH.acceleration * len)) : CATCH.speed;
  const desired = len ? max / len : 0;
  const ax = dx * desired - vx, az = dz * desired - vz;
  const k = Math.min(1, CATCH.acceleration * dt / (Math.hypot(ax, az) || 1e-9));
  return { x: vx + k * ax, z: vz + k * az };
}

type Point = { d: number; h: number; t: number };

export function samplePath(path: Point[], t: number) {
  let lo = 0, hi = path.length - 1;
  if (t <= 0) return path[0];
  if (t >= path[hi].t) return path[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (path[mid].t >= t) hi = mid; else lo = mid;
  }
  const a = path[lo], b = path[hi], p = (t - a.t) / (b.t - a.t);
  return { d: a.d + (b.d - a.d) * p, h: a.h + (b.h - a.h) * p };
}

function launch(x: number, z: number, angle: number, ax: number, az: number) {
  // Solve the batted distance including longitudinal wind; correct spray for crosswind.
  let lo = 65, hi = 185;
  const offset = (t: number) => [x - .5 * ax * t * t, z - .5 * az * t * t];
  for (let i = 0; i < 14; i++) {
    const ev = (lo + hi) / 2, probe = simulateBattedBall(ev, angle, 1);
    if (probe.distance < Math.hypot(...offset(probe.hangTime))) lo = ev;
    else hi = ev;
  }
  const ev = (lo + hi) / 2;
  const { path, hangTime, distance } = simulateBattedBall(ev, angle, 1);
  const [dx, dz] = offset(hangTime);
  const spray = Math.atan2(dx, dz);
  const position = (d: number, t: number) => ({
    x: d * Math.sin(spray) + .5 * ax * t * t, z: d * Math.cos(spray) + .5 * az * t * t,
  });
  const landing = position(distance, hangTime);
  // A player must get under the ball at glove height, not where it would bounce.
  let i = path.length - 1;
  while (i > 0 && path[i].h < 1.75) i--;
  const a = path[i], b = path[i + 1];
  const meetTime = a.t + (b.t - a.t) * (a.h - 1.75) / (a.h - b.h);
  const meet = position(samplePath(path, meetTime).d, meetTime);
  return { ev, path, angle, spray, hangTime, landing, meetTime, meet, distance: Math.hypot(landing.x, landing.z) };
}

/** Announce a bonus opportunity only while there is still time for the
 * glove to arrive. Ordinary catches never require a second input. */
export function fieldingCue(remaining: number, gap: number, locked: boolean) {
  if (remaining < .055) return gap<1.8 ? 'catch' : 'stretch';
  if (remaining <= .42 && gap <= 1.25) return 'jump';
  if (remaining <= .31 && gap >= 2.15 && gap <= 3.55) return 'dive';
  if (gap <= 1.25) return 'set';
  return locked ? 'running' : 'aim';
}

/** The ball skips past on a miss. Rebound is damped by the grass and the wall. */
export function looseBall(x:number,z:number,vx:number,vz:number,elapsed:number,venue?: Venue) {
  const t = clamp(elapsed,0,1.6);
  const slide = (1-Math.exp(-1.3*t))/1.3;
  const nextX = x + vx * slide, nextZ = z + vz * slide;
  const limit = fenceDistanceAt(Math.atan2(nextX,nextZ) * 180/Math.PI,venue) - .18;
  const distance = Math.hypot(nextX,nextZ);
  const ratio = distance > limit ? (limit - (distance - limit)*.16)/distance : 1;
  return {
    x:nextX*ratio, z:nextZ*ratio,
    y:.037 + Math.abs(Math.sin(6.8*t))*1.45*Math.exp(-2.3*t),
  };
}

/** Twelve readable drills: two clean fly balls, a short drop, then line drives and deep routes. */
export function planFly(n: number, fx: number, fz: number, random = Math.random, venue?: Venue) {
  const level = clamp((n - 1) / 11, 0, 1);
  const wind = n === 1 ? 0 : (.25 + .75 * level) * random() * 7;
  const dir = random() * 2 * Math.PI;
  const ax = Math.cos(dir) * wind * .05, az = Math.sin(dir) * wind * .05;
  const types = ['フライ', 'フライ', 'ポテンフライ', 'ライナー', 'フライ', '大飛球',
    'ライナー', 'ポテンフライ', '大飛球', 'ライナー', '大飛球', 'ライナー'];
  const label = types[(n - 1) % types.length];
  const low = label === 'ライナー';
  const angle = low ? 16 + random() * 5 : label === 'ポテンフライ' ? 40 + random() * 6
    : label === '大飛球' ? 27 + random() * 6 : 33 + random() * 6;
  const bearing = n === 1 ? -.3 : (label === 'ポテンフライ' ? -1.55 : label === '大飛球' ? 1.55 :
    (random() < .5 ? Math.PI : 0)) + (random() - .5) * 1.4;
  let wanted = low ? 6 + 10 * level : 7 + 17 * level;
  // If a route would leave the field, turn the drill around instead of counting a home run as a miss.
  let course = bearing;
  for (let attempt = 0; ; attempt++) {
    const target = limitOutfield(fx + Math.cos(course) * wanted, Math.max(56, fz + Math.sin(course) * wanted), 1.4,venue);
    const shot = launch(target.x, target.z, angle, ax, az);
    const gap = Math.hypot(shot.meet.x - fx, shot.meet.z - fz);
    const allowance = CATCH.speed * (shot.meetTime - CATCH.reveal - .48 - CATCH.speed / (2 * CATCH.acceleration));
    if ((gap <= allowance && gap >= wanted * .55) || attempt >= 4) {
      return { ...shot, label, ax, az, wind, dir, gap };
    }
    if (gap < wanted * .55) course = Math.atan2(84 - fz, -fx) + (random() - .5) * .8;
    else wanted = Math.max(2, wanted * .72);
  }
}
