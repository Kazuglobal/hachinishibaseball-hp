import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { MatchSession } from './match-session';

/** The same line score is shown in the dugout, at changeover and at full time. */
@Component({
  selector:'app-line-score',
  standalone:true,
  changeDetection:ChangeDetectionStrategy.OnPush,
  template: `
    @let state=game.state();
    <table aria-label="イニング別スコア">
      <thead>
        <tr>
          <th>TEAM</th>
          @for(run of state.teams[0].line;track $index) {
            <th [class.active]="state.inning===$index+1">{{$index+1}}</th>
          }
          <th>R</th><th>H</th>
        </tr>
      </thead>
      <tbody>
        @for(team of state.teams;track $index;let side=$index) {
          <tr>
            <th scope="row" [class.mine]="side===state.options.userSide">{{game.team(side===0?0:1)}}</th>
            @for(run of team.line;track $index;let n=$index) {
              <td [class.active]="state.inning===n+1 && state.half===side" [class.scored]="run">
                {{run ?? (state.reason==='skip' && side===1 && $last ? 'X' : '–')}}
              </td>
            }
            <td class="r">{{team.runs}}</td><td>{{team.hits}}</td>
          </tr>
        }
      </tbody>
    </table>
    @if(details && state.last;as last) {
      <div class="recent">{{last.inning}}回{{last.side===0?'表':'裏'}}　{{last.order}}番　{{last.label}}
        @if(last.scored) {<b>＋{{last.scored}}点</b>}
      </div>
    }
  `,
  styles:[`
    :host{display:block;font-variant-numeric:tabular-nums;container-type:inline-size}
    table{width:100%;table-layout:fixed;background:#031427;color:white;border:1px solid #88b4df42;border-collapse:collapse}
    th,td{text-align:center;border:1px solid #85abce30;padding:clamp(5px,1.7cqw,10px) 0;font:700 clamp(11px,3.9cqw,18px)/1.4 Arial,sans-serif}
    th:first-child{width:24%;font:800 clamp(10px,3.3cqw,15px) sans-serif}
    thead th{font-size:clamp(10px,3cqw,13px);color:#b5d2ed;background:#132943}
    .active{background:#234a6e;color:white}
    .scored,.r,.recent b{color:#ffcf77}
    .r{background:#122b48}
    .mine{color:#8edfff}
    .recent{color:#d1e4ff;font-weight:700;line-height:1.6;font-size:12px;margin-top:8px}
    .recent b{margin-left:8px}
  `],
})
export class LineScoreComponent {
  readonly game=inject(MatchSession);
  @Input() details=true;
}
