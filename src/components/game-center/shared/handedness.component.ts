import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import type { Hand, HandednessMode } from './handedness';

@Component({
  selector: 'app-handedness',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="hand-panel" aria-label="投手と打者の左右設定" role="group">
      <fieldset>
        <legend>投手 <small>{{mode === 'pitching' ? '自分' : '相手'}}</small></legend>
        <div class="choices">
          <label><input type="radio" [name]="mode + '-throw-hand'" [checked]="pitcher === 'right'" (change)="pitcherChange.emit('right')"><span>右投げ</span></label>
          <label><input type="radio" [name]="mode + '-throw-hand'" [checked]="pitcher === 'left'" (change)="pitcherChange.emit('left')"><span>左投げ</span></label>
        </div>
      </fieldset>
      <fieldset>
        <legend>打者 <small>{{mode === 'homerun' ? '自分' : '相手'}}</small></legend>
        <div class="choices">
          <label><input type="radio" [name]="mode + '-bat-hand'" [checked]="batter === 'right'" (change)="batterChange.emit('right')"><span>右打ち</span></label>
          <label><input type="radio" [name]="mode + '-bat-hand'" [checked]="batter === 'left'" (change)="batterChange.emit('left')"><span>左打ち</span></label>
        </div>
      </fieldset>
    </div>
  `,
  styles: [`
    :host {display:block; width:100%; margin-block:.75rem; color:#dbe9ef;}
    .hand-panel {
      border:1px solid #7aacc23b; border-radius:14px; padding:.65rem .65rem .7rem;
      display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:.75rem;
      background:linear-gradient(145deg,#102b3a,#091b28);
    }
    fieldset {min-width:0;border:0;padding:0;margin:0}
    legend {font-weight:800;font-size:.84rem;line-height:1.1;margin-bottom:.42rem;padding:0;}
    small {font-size:.68rem;color:#a9c4d3;font-weight:650;margin-left:.25rem;}
    .choices {display:grid;grid-template-columns:1fr 1fr;gap:.25rem;}
    label {position:relative;min-width:0;cursor:pointer;}
    input {position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;top:50%;left:50%;}
    span {
      min-height:44px;min-width:0;display:grid;place-items:center;border:1px solid #a9d3e32c;
      border-radius:8px;background:#0b202d;color:#b9d0dc;font-size:clamp(.73rem,3.2vw,.86rem);
      white-space:nowrap;font-weight:750;touch-action:manipulation;
    }
    input:checked + span {color:#fff7df;background:#755316;border-color:#ffd879;box-shadow:inset 0 1px #fff1aa81;}
    input:focus-visible + span {outline:2px solid #fff4ba;outline-offset:3px;}
    @media (max-width:340px) {.hand-panel {padding-inline:.45rem;gap:.5rem;}}
  `],
})
export class HandednessComponent {
  @Input() mode: HandednessMode = 'homerun';
  @Input() pitcher: Hand = 'right';
  @Input() batter: Hand = 'right';
  @Output() readonly pitcherChange = new EventEmitter<Hand>();
  @Output() readonly batterChange = new EventEmitter<Hand>();
}
