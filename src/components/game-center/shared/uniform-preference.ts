export const UNIFORMS = [
  { id: 'gray-red', name: 'えんじ', description: 'グレー地に赤のNISHI', mark: 'NISHI' },
  { id: 'classic-pinstripe', name: 'ストライプ', description: '白地に紺の縦縞', mark: '紺' },
  { id: 'classic', name: 'クラシック', description: 'いつもの白と紺', mark: '8' },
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
