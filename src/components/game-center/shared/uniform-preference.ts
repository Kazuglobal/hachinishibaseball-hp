export const UNIFORMS = [
  { id: 'classic', name: 'クラシック', description: 'いつもの白と紺', mark: '8' },
  { id: 'gray-red', name: 'グレー×赤', description: '赤い袖と胸文字', mark: 'NISHI' },
  { id: 'classic-pinstripe', name: '白×紺', description: '濃紺の長袖と左胸の組み文字', mark: '紺' },
] as const;
export type UniformId = typeof UNIFORMS[number]['id'];
/** Keep the same two teams on screen when cutting from the plate to the field. */
export const opposingUniform=(kit:UniformId):UniformId=>kit==='gray-red'?'classic':'gray-red';

const key = 'hachinishi.game.uniform.v1';
let lastChoice: UniformId = 'classic';
const isUniform = (value: string | null): value is UniformId => UNIFORMS.some(x => x.id === value);

export function readUniformPreference(): UniformId {
  if (typeof window === 'undefined') return 'classic';
  try {
    const saved = window.localStorage.getItem(key);
    if (saved === 'pinstripe') {
      lastChoice = 'classic-pinstripe';
      window.localStorage.setItem(key, lastChoice);
    } else if (isUniform(saved)) lastChoice = saved;
  } catch { /* Private storage can be unavailable; keep the in-tab choice. */ }
  return lastChoice;
}

export function saveUniformPreference(value: UniformId): void {
  if (!isUniform(value) || typeof window === 'undefined') return;
  lastChoice = value;
  try { window.localStorage.setItem(key, value); } catch { /* no account or writes outside browser */ }
}
