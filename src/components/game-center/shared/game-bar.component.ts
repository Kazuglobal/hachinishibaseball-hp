import { ChangeDetectionStrategy, Component, EventEmitter, inject, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatchSession } from '../games/match/match-session';
import { GameSettings } from './game-settings';

@Component({
  selector: 'app-game-bar',
  imports: [RouterLink],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <a routerLink="/game" aria-label="ゲーム選択に戻る">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7"/></svg>戻る
      </a>
      @if (match && match.screen() !== 'lobby' && match.screen() !== 'result' && match.screen() !== 'interval') {
        <h1 class="versus">
          <span [class.hit]="match.state().half===0">{{match.team(0)}} <b>{{match.state().teams[0].runs}}</b></span>
          <small>{{match.inningLabel()}}</small>
          <span [class.hit]="match.state().half===1"><b>{{match.state().teams[1].runs}}</b> {{match.team(1)}}</span>
        </h1>
      } @else { <h1>{{ title }}</h1> }
      <button type="button" (click)="soundChange.emit()" [attr.aria-pressed]="settings.sound()"
        [attr.aria-label]="settings.sound() ? '音 ON' : '音 OFF'">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9h4l5-5v16l-5-5H3z"/>
          @if(settings.sound()){ <path d="M16 8q4 4 0 8m3-11q7 7 0 14"/> }
          @else { <path d="m16 9 6 6m0-6-6 6"/> }
        </svg>
        {{settings.sound() ? 'ON' : 'OFF'}}
      </button>
    </header>
  `,
  styles: [`
    :host{display:block}
    header{container-type:inline-size;display:grid;align-items:center;grid-template-columns:1fr auto 1fr;gap:4px;min-height:clamp(48px,7svh,70px)}
    a,button{display:flex;align-items:center;min-height:44px;min-width:48px;gap:.2rem;color:#e0f0ff;font-weight:700;font-size:13px}
    button{justify-self:end;justify-content:end;font:bold 12px Arial,sans-serif;gap:7px;touch-action:manipulation}
    button[aria-pressed=true] svg{color:#83dbff}
    svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    h1{font-size:clamp(.84rem,4.55cqw,1.48rem);font-weight:900;line-height:1.15;letter-spacing:.025em;transform:skewX(-7deg);color:white}
    a:focus-visible,button:focus-visible{outline:3px solid #ffdf87;outline-offset:1px}
    /* In short landscapes the score is limited to the field's width. */
    .versus {display:flex;align-items:center;gap:clamp(4px,1.65cqw,16px);font-size:clamp(11px,3.9cqw,22px);transform:none}
    .versus span {display:flex;align-items:center;gap:clamp(3px,1.45cqw,16px);color:#cedbed;white-space:nowrap}
    .versus b {color:white;font:italic 900 1.5em/1 Arial}
    .versus .hit,.hit b {color:#ffda86}
    .versus small {font-size:.76em;border-radius:4px;background:#194778;padding:.4em .65em;white-space:nowrap}
    @container(max-width:355px) {
      a,button {min-width:42px;font-size:11px;gap:2px}
      svg {width:17px}
      .versus {letter-spacing:0}
    }
    @media(max-height:550px){header{min-height:44px}}
  `],
})
export class GameBarComponent {
  readonly match = inject(MatchSession,{optional:true});
  readonly settings = inject(GameSettings);
  @Input({ required: true }) title = '';
  @Output() readonly soundChange = new EventEmitter<void>();
}
