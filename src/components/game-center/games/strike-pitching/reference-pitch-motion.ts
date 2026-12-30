import { homePitcherPose, type PitchPose } from '../../shared/player-motion';
import { WINDUP_MS } from './pitch-model';

/** The camera and the live pitch now run on the same millisecond clock. */
export const PHOTO_WINDUP_MS = WINDUP_MS;
export const PITCH_STRIDE_MS = -0.32 * PHOTO_WINDUP_MS;
export const PITCH_PLANT_MS = -0.22 * PHOTO_WINDUP_MS;
export const PITCH_COCK_MS = -0.06 * PHOTO_WINDUP_MS;
export function referenceRearPitcherPose(ms:number,releaseX:number,releaseY:number,idle:number):PitchPose {
  return homePitcherPose(ms,releaseX,releaseY,idle);
}
