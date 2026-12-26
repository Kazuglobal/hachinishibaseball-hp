import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatchSession } from './match-session';

@Component({
  selector:'app-bases',
  standalone:true,
  changeDetection:ChangeDetectionStrategy.OnPush,
  template: `
    <span role="img" [attr.aria-label]="label()">
      @for (runner of game.state().bases; track $index) {
        <i aria-hidden="true" [class.on]="runner"></i>
      }
    </span>
  `,
  styles:[`
    :host{display:grid;place-items:center}
    span{display:block;position:relative;width:46px;height:30px}
    i{position:absolute;width:12px;height:12px;border-radius:1px;border:1px solid #95badd;background:#061324;transform:rotate(45deg)}
    i:first-child{top:15px;right:4px}i:nth-child(2){top:2px;left:17px}i:last-child{left:4px;top:15px}
    i.on{background:#ffda77;border-color:#ffde8c;box-shadow:0 0 8px #ffd36a47}
  `],
})
export class BasesComponent {
  readonly game=inject(MatchSession);
  readonly label=computed(()=>this.game.state().bases.map((n,i)=>n?['一塁','二塁','三塁'][i]:'')
    .filter(Boolean).join('、') || '走者なし');
}
