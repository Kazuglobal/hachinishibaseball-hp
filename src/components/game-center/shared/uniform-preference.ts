export const UNIFORMS = [
  { id: 'classic', name: 'クラシック', description: 'いつもの白と紺', mark: '8' },
  { id: 'gray-red', name: 'グレー×赤', description: 'えんじの帽子と赤い胸文字', mark: 'NISHI' },
  { id: 'classic-pinstripe', name: '白×紺', description: '細い縦縞と左胸の組み文字', mark: '紺' },
] as const;
export type HomeUniform = typeof UNIFORMS[number]['id'];
export const RIVAL_UNIFORMS = [
  { id:'maruta', name:'青森丸田' },
  { id:'komaru', name:'光丸' },
  { id:'ichiko', name:'八戸○第一' },
  { id:'seiai', name:'○愛' },
] as const;
export type RivalUniform = typeof RIVAL_UNIFORMS[number]['id'];
export type UniformId = HomeUniform | RivalUniform;

// The CPU cap and sleeve tiles use this order. Zero means a home kit.
export const rivalNumber=(kit:UniformId)=>RIVAL_UNIFORMS.findIndex(x=>x.id===kit)+1;
export const isRival=(kit:UniformId):kit is RivalUniform=>rivalNumber(kit)!==0;

/** Keep the same two teams on screen when cutting from the plate to the field. */
export const opposingUniform=(kit:UniformId):HomeUniform=>kit==='gray-red'?'classic-pinstripe':'gray-red';

const key = 'hachinishi.game.uniform.v1';
const defaultKit: HomeUniform = 'classic-pinstripe';
let lastChoice: HomeUniform = defaultKit;
const isUniform = (value: string | null): value is HomeUniform => UNIFORMS.some(x => x.id === value);

export function readUniformPreference(): HomeUniform {
  if (typeof window === 'undefined') return defaultKit;
  try {
    const saved = window.localStorage.getItem(key);
    if (saved === 'pinstripe') {
      lastChoice = 'classic-pinstripe';
      window.localStorage.setItem(key, lastChoice);
    } else if (isUniform(saved)) lastChoice = saved;
  } catch { /* Private storage can be unavailable; keep the in-tab choice. */ }
  return lastChoice;
}

export function saveUniformPreference(value: HomeUniform): void {
  if (!isUniform(value) || typeof window === 'undefined') return;
  lastChoice = value;
  try { window.localStorage.setItem(key, value); } catch { /* no account or writes outside browser */ }
}
