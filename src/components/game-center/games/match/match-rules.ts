import { recordPlay, validReplay, type ReplayRecord } from './replay-record';
import { isOpponent, opponentFor, type OpponentId } from './opponents';
import { runningSpeeds, validOrder } from './lineup';
import { doublePlayChance, canTakeExtra } from '../../shared/relay';
import { OUTCOME_LABEL, type BattedBallType, type PlayOutcome, type PlayResult } from '../../shared/baseball-physics';

/** Team zero bats first. Both line scores and the half-inning use the same index. */
export type Side = 0 | 1;
export type Length = 1 | 3 | 9;
export type Level = 'casual' | 'standard' | 'expert';
export interface MatchOptions {
  innings: Length;
  opponent?: OpponentId;
  order?: readonly number[];
  userSide: Side;
  fielding: 'manual' | 'auto';
  level: Level;
  pitcher?: 'right'|'left';
  batter?: 'right'|'left';
}
export interface Appearance {
  outcome: Exclude<PlayOutcome, 'foul'>;
  pitches: number;
  distance: number;
  battedType?: BattedBallType;
  turnTwo?: boolean;
  fielded?: boolean;
  fielder?: number;
  replay?:ReplayRecord;
}
interface Team {
  runs:number; hits:number; walks:number; strikeouts:number; homers:number;
  next:number; pitches:number; line:(number | null)[];
}
interface Decision {
  inning:number; side:Side; order:number;
  label:string; scored:number; outs:number; atBat:Appearance;
}
type Runners = [number,number,number]; // batting order on 1B, 2B, 3B. Zero means empty.
export interface MatchState {
  options: MatchOptions;
  inning: number;
  half: Side;
  teams: [Team,Team];
  outs: number;
  bases: Runners;
  phase: 'live' | 'change' | 'final';
  reason?: 'draw' | 'walkoff' | 'skip' | 'regulation';
  history: Decision[];
  last?: Decision;
}

function lineup(n:Length):Team {
  return {runs:0,hits:0,walks:0,strikeouts:0,homers:0,next:1,pitches:0,line:Array(n).fill(null)};
}

export function createMatch(options: MatchOptions):MatchState {
  const teams:MatchState['teams']=[lineup(options.innings),lineup(options.innings)];
  teams[0].line[0]=0;
  return {options,inning:1,half:0,teams,outs:0,bases:[0,0,0],phase:'live',history:[]};
}

export const playerAtBat = (s:MatchState) => s.half === s.options.userSide;
export const teamName = (s:MatchState, team:Side) => team === s.options.userSide ? '八戸西' : opponentFor(s.options.opponent).name;

export function appearance(outcome:PlayOutcome,pitches:number,play?:PlayResult|null,fielded=false):Appearance {
  if (outcome === 'foul') throw new Error('A foul does not end a plate appearance');
  return {
    outcome,pitches,distance:play?.distance ?? 0,battedType:play?.battedType ?? undefined,
    turnTwo:play ? doublePlayChance(play) : false,
    fielded,fielder:play?.fielding?.index,replay:play ? recordPlay(play) : undefined,
  };
}

const positions=['ピッチャー','ファースト','セカンド','ショート','サード','レフト','センター','ライト','キャッチャー'];
function fieldOut(a:Appearance) {
  if (a.fielder===undefined || !a.battedType) return OUTCOME_LABEL.out;
  const kind={ground:'ゴロ',liner:'ライナー',fly:'フライ',popup:'フライ'}[a.battedType];
  return positions[a.fielder]+kind;
}

function moveRunners(s:MatchState,a:Appearance,order:number) {
  const [first,second,third]=s.bases;
  const speeds=runningSpeeds(s);
  let bases:Runners=[...s.bases];
  let scored=0, outs=0;
  let label=OUTCOME_LABEL[a.outcome];
  switch (a.outcome) {
    case 'strikeout': outs=1; break;
    case 'walk':
      if(first && second && third) { scored=1; label='押し出し四球'; }
      bases=[order,first || second,first && second ? second : third];
      break;
    case 'out': {
      outs=1;
      label=fieldOut(a);
      if (s.outs===2) break;
      if (a.battedType==='fly' && a.distance>=73 && third) {
        label='犠牲フライ';
        scored=1;
        bases[2]=0;
      } else if (a.battedType==='ground' && first && a.turnTwo) {
        label='併殺打';
        outs=2;
        if (!s.outs && third) scored=1;
        bases=[0,0,second];
      } else if (a.battedType==='ground' && first) {
        // Throw to first. Occupied bases in front of the lead runner push him up one.
        if (second && third) scored=1;
        bases=[0,first,second || third];
      }
      break;
    }
    case 'single': {
      const scoreSecond = second && canTakeExtra('single',2,a.distance,s.outs,speeds?.[2]);
      scored=Number(!!third)+Number(!!scoreSecond);
      const extra = first && (!second || scoreSecond) && canTakeExtra('single',1,a.distance,s.outs,speeds?.[1]);
      bases=[order,extra ? 0 : first,scoreSecond || !second ? (extra ? first : 0) : second];
      break;
    }
    case 'double': {
      const scoreFirst = first && canTakeExtra('double',1,a.distance,s.outs,speeds?.[1]);
      scored=Number(!!third)+Number(!!second)+Number(!!scoreFirst);
      bases=[0,order,scoreFirst ? 0 : first];
      break;
    }
    case 'triple':
      scored=s.bases.filter(Boolean).length;
      bases=[0,0,order];
      break;
    case 'homerun':
      scored=s.bases.filter(Boolean).length+1;
      label=['','ソロホームラン','2ランホームラン','3ランホームラン','満塁ホームラン'][scored];
      bases=[0,0,0];
      break;
  }
  return {bases,outs,scored,label};
}

/** This is the only place where a match score can change. The visual result
 * stays on the field until the caller moves to the next batter or interval. */
export function completePlate(s:MatchState, atBat:Appearance):MatchState {
  if (s.phase!=='live') return s;
  const side=s.half, hitting=s.teams[side], order=hitting.next;
  const moved=moveRunners(s,atBat,order);
  const lastHalf=side===1 && s.inning===s.options.innings;
  // Once the winning run crosses, trailing runners score only on a home run.
  const scored=lastHalf && atBat.outcome!=='homerun'
    ? Math.min(moved.scored,1+s.teams[0].runs-hitting.runs) : moved.scored;
  const isHit=['single','double','triple','homerun'].includes(atBat.outcome);
  const updated:Team={
    ...hitting, runs:hitting.runs+scored, hits:hitting.hits+Number(isHit),
    walks:hitting.walks+Number(atBat.outcome==='walk'),
    homers:hitting.homers+Number(atBat.outcome==='homerun'),
    strikeouts:hitting.strikeouts+Number(atBat.outcome==='strikeout'),
    pitches:hitting.pitches+atBat.pitches, next:order%9+1, line:[...hitting.line],
  };
  updated.line[s.inning-1]=(updated.line[s.inning-1] ?? 0)+scored;
  const teams:MatchState['teams']=[...s.teams];
  teams[side]=updated;
  const outs=s.outs+moved.outs;
  const last:Decision={inning:s.inning,side,order,label:moved.label,scored,outs:moved.outs,atBat};
  let reason:MatchState['reason'];
  if (lastHalf && teams[1].runs>teams[0].runs) reason='walkoff';
  else if (outs===3 && s.inning===s.options.innings) {
    if (side===0 && teams[1].runs>teams[0].runs) reason='skip';
    if (side===1) reason=teams[0].runs===teams[1].runs ? 'draw' : 'regulation';
  }
  return {...s,teams,outs,bases:moved.bases,last,reason,
    phase:reason ? 'final' : outs===3 ? 'change' : 'live', history:[...s.history,last]};
}

export function advanceHalf(s:MatchState):MatchState {
  if (s.phase!=='change') return s;
  const half=s.half===0 ? 1 : 0;
  const inning=s.inning+s.half;
  const teams:MatchState['teams']=[...s.teams];
  teams[half]={...teams[half],line:[...teams[half].line]};
  teams[half].line[inning-1]=0;
  return {...s,teams,inning,half,outs:0,bases:[0,0,0],phase:'live'};
}

/** Checkpoints store completed plays only. Recompute all derived totals on
 * restore, never deserialize arbitrary player objects or full animation paths. */
export function matchSnapshot(s:MatchState) {
  return JSON.stringify({options:s.options,plays:s.history.map(h=>h.atBat),change:s.phase==='change'});
}

export function restoreMatch(raw:string | null):MatchState | null {
  if (!raw || raw.length > 400000) return null;
  try {
    const {options,plays,change}=JSON.parse(raw);
    if (![1,3,9].includes(options.innings) || ![0,1].includes(options.userSide)
      || (options.opponent!==undefined && !isOpponent(options.opponent))
      || (options.order!==undefined && !validOrder(options.order))
      || !['casual','standard','expert'].includes(options.level) || !['manual','auto'].includes(options.fielding)
      || ![undefined,'left','right'].includes(options.pitcher) || ![undefined,'left','right'].includes(options.batter)
      || typeof change!=='boolean' || !Array.isArray(plays) || plays.length>600) return null;
    let state=createMatch(options);
    for (const a of plays) {
      if (state.phase==='final' || !['single','double','triple','homerun','walk','strikeout','out'].includes(a.outcome)
        || !Number.isInteger(a.pitches) || a.pitches<1 || a.pitches>500
        || !Number.isFinite(a.distance) || a.distance<0 || a.distance>300
        || (a.fielder!==undefined && (!Number.isInteger(a.fielder) || a.fielder<0 || a.fielder>=positions.length))
        || ![undefined,'popup','fly','ground','liner'].includes(a.battedType)
        || ![undefined,true,false].includes(a.turnTwo) || ![undefined,true,false].includes(a.fielded)) return null;
      // Old saves have no replay. A damaged clip must not cost the game.
      if (a.replay!==undefined && !validReplay(a.replay)) delete a.replay;
      state=completePlate(advanceHalf(state),a);
    }
    if(state.phase==='final' || (change && state.phase!=='change')) return null;
    return change ? state : advanceHalf(state);
  } catch { return null; }
}
