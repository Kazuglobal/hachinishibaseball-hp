import { RUN } from '../../shared/field-defense';
import type { MatchOptions, MatchState, Side } from './match-rules';

export interface Player {
  number:number;
  position:string;
  contact:number;
  power:number;
  speed:number;
}

// Fictional ratings for this game. The number, not an array index, identifies a player.
export const ROSTER:readonly Player[]=[
  {number:8,position:'中堅手',contact:78,power:56,speed:92},
  {number:4,position:'二塁手',contact:91,power:41,speed:78},
  {number:6,position:'遊撃手',contact:86,power:77,speed:84},
  {number:3,position:'一塁手',contact:69,power:95,speed:49},
  {number:9,position:'右翼手',contact:73,power:84,speed:65},
  {number:5,position:'三塁手',contact:72,power:68,speed:61},
  {number:2,position:'捕手',contact:76,power:54,speed:48},
  {number:7,position:'左翼手',contact:62,power:58,speed:82},
  {number:1,position:'投手',contact:51,power:42,speed:54},
];
export const INITIAL_ORDER:readonly number[]=ROSTER.map(p=>p.number);

export function opponentHand(order:number) {
  return [1,3,6,8].includes(order) ? 'left' : 'right';
}

export function validOrder(order:unknown):order is number[] {
  return Array.isArray(order) && order.length===9 && new Set(order).size===9
    && order.every(n=>Number.isInteger(n) && n>=1 && n<=9);
}

export function swapPlayers(order:readonly number[],a:number,b:number) {
  const updated=[...order];
  if (a>=0 && a<9 && b>=0 && b<9) [updated[a],updated[b]]=[updated[b],updated[a]];
  return updated;
}

export function playerAt(options:MatchOptions,order:number) {
  const number=(options.order ?? INITIAL_ORDER)[order-1];
  return ROSTER.find(p=>p.number===number) ?? ROSTER[0];
}

export function playerTraits(player:Player) {
  return {
    missScale:1+(78-player.contact)/236,
    exitScale:1+(player.power-56)/510,
    runSpeed:RUN.speed*(1+(player.speed-70)/485),
  };
}

/** Snapshot the lineup before the score and base occupants change. */
export function runnerNumbers(state:MatchState) {
  const order=state.half===state.options.userSide ? state.options.order ?? INITIAL_ORDER : INITIAL_ORDER;
  return [state.teams[state.half].next,...state.bases].map(n=>order[n-1] ?? 0);
}

export function runningSpeeds(state:MatchState) {
  if (state.half!==state.options.userSide) return undefined;
  return [state.teams[state.half].next,...state.bases].map(order =>
    order ? playerTraits(playerAt(state.options,order)).runSpeed : RUN.speed);
}

export function boxScore(state:MatchState,side:Side) {
  const home=side===state.options.userSide;
  const rows=INITIAL_ORDER.map((_,i)=>({
    player:home ? playerAt(state.options,i+1) : ROSTER[i],
    order:i+1,appearances:0,atBats:0,hits:0,homers:0,rbi:0,walks:0,strikeouts:0,sacrifices:0,
  }));
  for (const e of state.history) {
    if(e.side!==side) continue;
    const r=rows[e.order-1],outcome=e.atBat.outcome;
    r.appearances++;
    if(outcome==='walk') r.walks++;
    else if(e.label==='犠牲フライ') r.sacrifices++;
    else r.atBats++;
    if(['single','double','triple','homerun'].includes(outcome)) r.hits++;
    if(outcome==='homerun') r.homers++;
    if(outcome==='strikeout') r.strikeouts++;
    if(e.outs<2) r.rbi+=e.scored;
  }
  return rows;
}
