import { opposingUniform, type HomeUniform, type UniformId } from '../../shared/uniform-preference';

export const OPPONENTS = [
  { id:'minato', name:'港クラブ' },
  { id:'maruta', name:'青森丸田' },
  { id:'komaru', name:'光丸' },
] as const;
export type OpponentId = typeof OPPONENTS[number]['id'];

export function isOpponent(id:unknown): id is OpponentId {
  return OPPONENTS.some(team=>team.id===id);
}

/** Matches saved before opponent selection always played against Minato. */
export function opponentFor(id?:OpponentId) {
  return OPPONENTS.find(team=>team.id===id) ?? OPPONENTS[0];
}

export function opponentUniform(id:OpponentId|undefined, home:HomeUniform):UniformId {
  return !id || id==='minato' ? opposingUniform(home) : id;
}
