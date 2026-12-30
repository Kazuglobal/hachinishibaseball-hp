import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SEOService } from '../../../../services/seo.service';
import { FlightReplayComponent } from '../../shared/flight-replay.component';
import { GameBarComponent } from '../../shared/game-bar.component';
import { GamePhotoComponent } from '../../shared/game-photo.component';
import { GameSettings } from '../../shared/game-settings';
import { HandednessComponent } from '../../shared/handedness.component';
import { readHandedness, type Hand } from '../../shared/handedness';
import { VenuePickerComponent } from '../../shared/venue-picker.component';
import { CatchFlyComponent } from '../catch-fly/catch-fly.component';
import { HomerunChallengeComponent } from '../homerun-challenge/homerun-challenge.component';
import { StrikePitchingComponent } from '../strike-pitching/strike-pitching.component';
import { MatchSession } from './match-session';
import { LineScoreComponent } from './line-score.component';
import type { MatchOptions, Side } from './match-rules';
import { OrderSheetComponent } from './order-sheet.component';
import { boxScore } from './lineup';

@Component({
  standalone:true,
  selector:'app-baseball-match',
  providers:[MatchSession],
  imports:[OrderSheetComponent, GameBarComponent, GamePhotoComponent, VenuePickerComponent, HandednessComponent, LineScoreComponent,
    FlightReplayComponent, RouterLink, HomerunChallengeComponent, StrikePitchingComponent, CatchFlyComponent],
  templateUrl:'./match.component.html',
  styleUrl:'./match.component.css',
  changeDetection:ChangeDetectionStrategy.OnPush,
})
export class MatchComponent {
  @ViewChild('stage') private stage?:ElementRef<HTMLElement>;
  readonly game=inject(MatchSession);
  readonly settings=inject(GameSettings);
  readonly options=signal<MatchOptions>({
    ...this.game.state().options,
    pitcher:readHandedness('pitching').pitcher, batter:readHandedness('homerun').batter,
    ...(this.game.resumePoint()?.options ?? {}),
  });
  readonly levels=[
    {id:'casual',label:'やさしい',hint:'打撃の判定は広め。投球メーターもゆっくり。'},
    {id:'standard',label:'標準',hint:'打撃と配球の両方が勝負。初球は直球。'},
    {id:'expert',label:'上級',hint:'打者の読みが鋭く、初球から変化球も。'},
  ] as const;
  readonly levelInfo=computed(()=>this.levels.find(l=>l.id===this.options().level)!);
  readonly ours=computed(()=>this.game.state().teams[this.game.state().options.userSide]);
  readonly other=computed(()=>this.game.state().teams[1-this.game.state().options.userSide]);
  readonly outcome=computed(()=>{
    const margin=this.ours().runs-this.other().runs;
    const walkoff=this.game.state().reason==='walkoff';
    if (!margin) return '引き分け';
    return (walkoff?'サヨナラ':'')+(margin>0?'勝利':'敗戦');
  });
  readonly cardSide=signal<Side|null>(null);
  readonly box=computed(()=>{
    const s=this.game.state();
    return boxScore(s,this.cardSide() ?? s.options.userSide);
  });
  readonly history=computed(()=>[...this.game.state().history].reverse());
  readonly roundRuns=computed(()=>{
    const state=this.game.state();
    return state.teams[state.half].line[state.inning-1] ?? 0;
  });

  constructor() {
    inject(SEOService).updateSEO({
      title:'対CPU戦 | 八戸西高校 野球部OB会',
      description:'八戸西で打撃・投球・外野守備をつないで遊ぶ野球ゲーム。1回、3回、9回の試合を選べます。',
      keywords:'野球ゲーム,八戸西,対戦,打撃,投球,守備',
      url:'https://hachinohenishibaseball.com/game/match',
    });
    effect(() => {
      if (typeof Image==='undefined') return;
      const scene=this.game.screen();
      if(scene!=='lobby' && scene!=='interval') return;
      const batting=scene==='lobby' ? this.options().userSide===0 : !this.game.playerBatting();
      this.game.images.prepare(this.settings.venue(),batting);
    });
    effect(() => {
      const scene=this.game.screen();
      if (scene==='interval' || scene==='result') this.cardSide.set(null);
      if (scene==='lobby' || scene==='result' || scene==='interval') {
        queueMicrotask(()=>{
          const main=this.stage?.nativeElement;
          main?.focus({preventScroll:true});
          main?.scrollIntoView({block:'start',behavior:'instant'});
        });
      }
    });
  }

  update(change:Partial<MatchOptions>) {
    this.options.update(options=>({...options,...change}));
  }

  setHand(role:'pitcher'|'batter',hand:Hand) {
    this.update({[role]:hand});
  }

  lobby() {
    this.options.set({...this.game.state().options});
    this.game.screen.set('lobby');
  }
}
