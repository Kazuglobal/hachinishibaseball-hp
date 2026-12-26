import { test, expect } from '@playwright/test';
import {
  FIELD, PITCH_TYPE_LIST, breakOffsetAt, computeContact, resolveBattedBall, fenceCrossing,
  simulateBattedBall, fenceDistanceAt, pitchFlightTime, SWING_WINDOW_MS,
} from '../src/components/game-center/shared/baseball-physics';
import {
  BATTING, swingClock, choosePitch, flightClock, flightPoint, randomStream,
} from '../src/components/game-center/games/homerun-challenge/batting';

const neutral = () => .5;

test('all six pitches leave the same hand and reach the intended location', () => {
  for (const pitch of PITCH_TYPE_LIST) {
    for (const t of [-1, 0, 1, 2]) expect(breakOffsetAt(pitch, t)).toEqual({ x: 0, y: 0 });
    expect(breakOffsetAt(pitch, .5).y * pitch.break.y).toBeLessThan(0);
    expect(pitchFlightTime(pitch.speedKmh[0])).toBeGreaterThan(pitchFlightTime(pitch.speedKmh[1]));
  }
});

test('a right-handed swing pulls early, goes opposite late, misses outside the window', () => {
  const hit = (timingErrorMs: number) => computeContact({ timingErrorMs, verticalMissCm: 0 }, neutral);
  expect(hit(-30).sprayAngleDeg).toBeLessThan(0);
  expect(hit(30).sprayAngleDeg).toBeGreaterThan(0);
  expect(resolveBattedBall(hit(-70), neutral).outcome).toBe('foul');
  expect(hit(SWING_WINDOW_MS).whiff).toBeTruthy();
  expect(resolveBattedBall(hit(0), neutral).outcome).toBe('homerun');
});

test('a drive that would land beyond the fence but hits the wall stays in play', () => {
  const contact = computeContact({ timingErrorMs: 0, verticalMissCm: 0 }, neutral);
  const low = { ...contact, exitVelocityKmh: 156, launchAngleDeg: 28 };
  const arc = simulateBattedBall(low.exitVelocityKmh, low.launchAngleDeg, low.backspin);
  expect(arc.distance).toBeGreaterThan(FIELD.FENCE_CENTER);
  expect(fenceCrossing(arc, 0)?.h).toBeLessThan(FIELD.FENCE_HEIGHT);
  const result = resolveBattedBall(low, neutral);
  expect(result.outcome).toBe('double');
  expect(result.trajectory?.path.at(-1)?.d).toBe(fenceDistanceAt(0));
  expect(resolveBattedBall({ ...low, sprayAngleDeg: 33 }, neutral).outcome).toBe('homerun');
});

test('pitch replay, samples, and simulated elapsed time are independent of render frequency', () => {
  const pattern = (seed: number) => {
    const r = randomStream(seed);
    return Array.from({ length: 25 }, (_, i) => choosePitch(1 + i % 5, 1, 2, r));
  };
  expect(pattern(432)).toEqual(pattern(432));
  expect(pattern(432)).not.toEqual(pattern(433));
  const first = choosePitch(1, 0, 0, randomStream(1));
  expect(first.location).toEqual({ x: 0, y: 0 });
  expect(first.pitch.id).toBe('fastball');
  const arc = simulateBattedBall(160, 28);
  for (let i = 1; i < arc.path.length; i++) expect(arc.path[i].t).toBeGreaterThan(arc.path[i - 1].t);
  for (const hz of [30, 60, 120]) {
    const points = Array.from({ length: hz + 1 }, (_, i) => {
      const clock = flightClock(i * 1000 / hz + BATTING.presentationMs, arc);
      return flightPoint(arc, clock.time);
    });
    expect(points[0].d).toBe(0);
    expect(points.at(-1)).toEqual(flightPoint(arc, flightClock(1000 + BATTING.presentationMs, arc).time));
    expect(points.every((p, i) => i === 0 || p.d > points[i - 1].d)).toBeTruthy();
  }
});

test('リフレッシュレートにかかわらずジャストミートの静止中はバットと打球が同じ時刻になる',()=>{
  const start=73;
  const impact=start+BATTING.swingLagMs;
  expect(swingClock(start,start,null,0)).toBe(-BATTING.swingLagMs);
  expect(swingClock(impact,start,null,0)).toBe(0);
  for(const fps of [24,30,50,60,90,120,144]){
    const frame=Math.ceil(impact*fps/1000)*1000/fps;
    for(const hold of [0,24,58]){
      expect(swingClock(frame,start,frame,hold)).toBe(0);
      expect(swingClock(frame+hold,start,frame,hold)).toBeCloseTo(0,5);
      expect(swingClock(frame+hold+45,start,frame,hold)).toBeCloseTo(45,5);
    }
  }
});
