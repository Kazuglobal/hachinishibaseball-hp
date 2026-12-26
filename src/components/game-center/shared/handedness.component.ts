import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import type { Hand, HandednessMode } from './handedness';

@Component({
  selector: 'app-handedness',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="hand-panel" aria-label="投手と打者の左右設定" role="group">
      <fieldset>
        <legend>投手 <small>{{mode === 'homerun' ? '相手' : '自分'}}</small></legend>
        <div class="choices">
          <label><input type="radio" [name]="mode + '-throw-hand'" [checked]="pitcher === 'right'" (change)="pitcherChange.emit('right')"><span>右投げ</span></label>
          <label><input type="radio" [name]="mode + '-throw-hand'" [checked]="pitcher === 'left'" (change)="pitcherChange.emit('left')"><span>左投げ</span></label>
        </div>
      </fieldset>
      <fieldset>
        <legend>打者 <small>{{mode === 'pitching' ? '相手' : '自分'}}</small></legend>
        <div class="choices">
          <label><input type="radio" [name]="mode + '-bat-hand'" [checked]="batter === 'right'" (change)="batterChange.emit('right')"><span>右打ち</span></label>
          <label><input type="radio" [name]="mode + '-bat-hand'" [checked]="batter === 'left'" (change)="batterChange.emit('left')"><span>左打ち</span></label>
        </div>
      </fieldset>
    </div>
  `,
  styles: [`
    :host {display:block; width:100%; color:#dfecfb;}
    .hand-panel {
      display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:.75rem;
    }
    fieldset {min-width:0;border:0;padding:0;margin:0}
    legend {font-weight:800;font-size:.84rem;line-height:1.1;margin-bottom:.42rem;padding:0;}
    small {font-size:.68rem;color:#a9c4d3;font-weight:650;margin-left:.25rem;}
    .choices {display:grid;grid-template-columns:1fr 1fr;gap:.25rem;}
    label {position:relative;min-width:0;cursor:pointer;}
    input {position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;top:50%;left:50%;}
    span {
      min-height:44px;min-width:0;display:grid;place-items:center;border:1px solid #89acd04f;
      border-radius:5px;background:#081932;color:#c4d6e9;font-size:clamp(.73rem,3.2vw,.86rem);
      white-space:nowrap;font-weight:750;touch-action:manipulation;
    }
    input:checked + span {color:#fff;background:linear-gradient(#1e5389,#0c325f);border-color:#6bbfff;box-shadow:inset 0 1px #ffffff3d;}
    input:focus-visible + span {outline:2px solid #fff4ba;outline-offset:3px;}
    @media (max-width:360px),(max-height:540px) {.hand-panel {gap:.45rem;}span{font-size:12px}legend{font-size:12px;margin-bottom:5px}}
  `],
})
export class HandednessComponent {
  @Input() mode: HandednessMode | 'match' = 'homerun';
  @Input() pitcher: Hand = 'right';
  @Input() batter: Hand = 'right';
  @Output() readonly pitcherChange = new EventEmitter<Hand>();
  @Output() readonly batterChange = new EventEmitter<Hand>();
}
