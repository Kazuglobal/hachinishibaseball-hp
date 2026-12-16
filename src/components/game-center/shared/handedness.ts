export type Hand = 'right' | 'left';
export type HandednessMode = 'homerun' | 'pitching';
export interface Handedness { pitcher: Hand; batter: Hand }

const key = (mode: HandednessMode) => `hachinishi_game_hands_v1_${mode}`;
const fromValue = (value: unknown): Hand => value === 'left' ? 'left' : 'right';

export function handSign(hand: Hand): 1 | -1 { return hand === 'left' ? -1 : 1; }

export function readHandedness(mode: HandednessMode): Handedness {
  if (typeof window === 'undefined') return { pitcher: 'right', batter: 'right' };
  try {
    const stored = JSON.parse(window.localStorage.getItem(key(mode)) ?? 'null');
    return { pitcher: fromValue(stored?.pitcher), batter: fromValue(stored?.batter) };
  } catch {
    return { pitcher: 'right', batter: 'right' };
  }
}

export function saveHandedness(mode: HandednessMode, config: Handedness): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key(mode), JSON.stringify({
      pitcher: fromValue(config.pitcher), batter: fromValue(config.batter),
    }));
  } catch {
    // Browsers that block storage can still use the current selection.
  }
}
