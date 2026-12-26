import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { INITIAL_ORDER, ROSTER, swapPlayers } from './lineup';

@Component({
  selector:'app-order-sheet',
  standalone:true,
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
    <button type="button" class="open" (click)="open(sheet)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10"/></svg>
      {{edited()?'打順を確認':'打順を変更'}}
    </button>
    <dialog #sheet aria-labelledby="lineup-heading" (close)="picked.set(-1)">
      <div class="card">
        <div class="head">
          <h2 id="lineup-heading">八戸西の打順</h2>
          <button class="cancel" type="button" (click)="sheet.close()">キャンセル</button>
        </div>
        <div class="help" aria-live="polite">
          {{picked()===-1?'入れ替えたい2人を順に選んでください。':(picked()+1)+'番と入れ替える選手を選択'}}
        </div>
        <div class="row label"><span>打順</span><span>背番号・守備</span><span>ミート</span><span>長打</span><span>走力</span></div>
        <div class="players">
          @for(p of roster();track $index;let i=$index) {
            <button type="button" class="row" (click)="choose(i)" [attr.aria-pressed]="picked()===i">
              <em>{{i+1}}番</em><b><small>#{{p.number}}</small> {{p.position}}</b>
              @for(stat of [p.contact,p.power,p.speed];track $index) {
                <strong [class.star]="stat>=80" [class.hot]="stat>=90">
                  {{stat}}<i [style.width.%]="stat"></i>
                </strong>
              }
            </button>
          }
        </div>
        <div class="actions">
          <button class="reset" type="button" (click)="reset()">初期の打順</button>
          <button class="save" type="button" (click)="apply(sheet)">この打順で決定</button>
        </div>
      </div>
    </dialog>
  `,
  styleUrl:'./order-sheet.component.css',
})
export class OrderSheetComponent {
  readonly order=input<readonly number[]>();
  readonly selected=output<readonly number[]>();
  readonly draft=signal<readonly number[]>(INITIAL_ORDER);
  readonly picked=signal(-1);
  readonly edited=computed(()=>this.order()?.some((n,i)=>n!==INITIAL_ORDER[i]));
  readonly roster=computed(()=>this.draft().map(number=>ROSTER.find(player=>player.number===number)!));

  open(dialog:HTMLDialogElement) {
    this.draft.set(this.order() ?? INITIAL_ORDER);
    this.picked.set(-1);
    dialog.showModal();
  }
  choose(slot:number) {
    const from=this.picked();
    if (from===-1) { this.picked.set(slot); return; }
    this.draft.update(order=>swapPlayers(order,from,slot));
    this.picked.set(-1);
  }
  reset() {
    this.picked.set(-1);
    this.draft.set(INITIAL_ORDER);
  }
  apply(dialog:HTMLDialogElement) {
    this.selected.emit(this.draft());
    dialog.close();
  }
}
