import { computed, inject, Injectable, signal } from '@angular/core';
import { type PlayOutcome, type PlayResult } from '../../shared/baseball-physics';
import { type FlightClip } from '../../shared/flight-replay.component';
import { ParkCache } from '../../shared/stadium';
import { opponentUniform } from './opponents';
import { GameSettings } from '../../shared/game-settings';
import {
  advanceHalf, appearance, completePlate, createMatch, matchSnapshot, playerAtBat,
  restoreMatch, teamName, type MatchOptions, type MatchState, type Side,
} from './match-rules';
import { restorePlay } from './replay-record';
import { fieldedPlay, playableFly, type PlayableFly } from './match-field';

const slot='hachinishi.match.v1';
const defaults:MatchOptions={innings:1,userSide:0,fielding:'manual',level:'standard'};
type Screen='lobby'|'batting'|'pitching'|'fielding'|'interval'|'result';
type FieldingTurn={play:PlayResult; shot:PlayableFly; pitches:number};

/** Provided only by the match route. Standalone drills keep their original
 * scoring and never require a match, storage or a network connection. */
@Injectable()
export class MatchSession {
  readonly screen=signal<Screen>('lobby');
  readonly state=signal(createMatch(defaults));
  readonly savingAvailable=signal(true);
  readonly resumePoint=signal<MatchState|null>(this.load());
  readonly clips=signal<FlightClip[]>([]);
  readonly pending=signal<FieldingTurn|null>(null);
  readonly playerBatting=computed(()=>playerAtBat(this.state()));
  readonly offense=computed(()=>this.state().teams[this.state().half]);
  readonly inningLabel=computed(()=>this.state().inning+'回'+(this.state().half===0?'表':'裏'));
  readonly fieldName=computed(()=> {
    const index=this.pending()?.shot.index;
    return index===5 ? 'レフト' : index===7 ? 'ライト' : 'センター';
  });
  readonly difficulty=computed(()=>this.state().options.level);
  readonly images=new ParkCache();
  private readonly settings=inject(GameSettings);
  get userKit() { return this.settings.uniform(); }
  get opponentKit() { return opponentUniform(this.state().options.opponent,this.userKit); }
  readonly pitchRead=computed(()=>({casual:-.21,standard:0,expert:.27})[this.difficulty()]);
  readonly meterSpeed=computed(()=>({casual:1.32,standard:1,expert:.84})[this.difficulty()]);
  readonly missPenalty=computed(()=>({casual:.76,standard:1,expert:1.18})[this.difficulty()]);
  private recorded=false;

  team(side:Side) { return teamName(this.state(),side); }
  stamina(pitches:number) {
    const loss=this.state().options.innings===9 ? .72 : this.state().options.innings===3 ? 1.45 : 2;
    return Math.max(0,100-Math.floor(pitches*loss));
  }

  start(options:MatchOptions) {
    this.clips.set([]);
    this.pending.set(null);
    this.state.set(createMatch({...options}));
    this.recorded=false;
    this.save();
    this.enter();
  }

  resume() {
    const saved=this.resumePoint();
    if(!saved) return;
    this.recorded=false;
    this.pending.set(null);
    const clips:FlightClip[]=[];
    let before=createMatch(saved.options);
    for (const {atBat} of saved.history) {
      const play=restorePlay(before,atBat);
      if(play) clips.push(this.clip(play,before));
      before=advanceHalf(completePlate(before,atBat));
    }
    this.clips.set(clips);
    this.state.set(saved);
    this.enter();
  }

  private enter() {
    const {phase}=this.state();
    this.screen.set(phase==='final'?'result':phase==='change'?'interval':
      this.playerBatting()?'batting':'pitching');
  }

  change() {
    if(this.screen()!=='interval') return;
    this.recorded=false;
    this.state.update(advanceHalf);
    this.save();
    this.enter();
  }

  offerFielding(play:PlayResult,pitches:number) {
    if(this.state().options.fielding!=='manual' || this.screen()!=='pitching') return false;
    const shot=playableFly(play);
    if(!shot) return false;
    this.pending.set({shot,play,pitches});
    this.screen.set('fielding');
    return true;
  }

  fieldResult(caught:boolean, time:number) {
    const pending=this.pending()!;
    const play=fieldedPlay(pending.play,caught,time);
    return this.record(play.outcome,pending.pitches,play);
  }

  private clip(play:PlayResult,state:MatchState):FlightClip {
    const batting=playerAtBat(state);
    const label=state.inning+'回'+(state.half ? '裏' : '表')+' '+teamName(state,state.half)+' '+state.teams[state.half].next+'番';
    // During resume the saved plays are rebuilt before the live signal is replaced.
    const away=opponentUniform(state.options.opponent,this.userKit);
    return {play,label,uniform:batting ? away : this.userKit,
      battingKit:batting ? this.userKit : away};
  }

  record(outcome:PlayOutcome,pitches:number,play?:PlayResult|null) {
    const before=this.state();
    if (this.recorded || before.phase!=='live') return before.last!;
    this.recorded=true;
    const input=appearance(outcome,pitches,play,this.screen()==='fielding');
    const after=completePlate(before,input);
    if (play?.trajectory) {
      this.clips.update(clips=>[...clips,this.clip(play,before)]);
    }
    this.state.set(after);
    this.save();
    return after.last!;
  }

  /** Called only after the result animation. A true return unmounts the
   * calling component and hands control to a different scene. */
  next() {
    const from=this.screen();
    this.pending.set(null);
    this.recorded=false;
    this.enter();
    return from!==this.screen();
  }

  private load() {
    try {return restoreMatch(localStorage.getItem(slot));} catch {
      this.savingAvailable.set(false);
      return null;
    }
  }

  private save() {
    const s=this.state();
    this.resumePoint.set(s.phase==='final' ? null : s);
    try {
      if (s.phase==='final') localStorage.removeItem(slot);
      else localStorage.setItem(slot,matchSnapshot(s));
      this.savingAvailable.set(true);
    } catch {
      this.savingAvailable.set(false);
    }
  }
}
