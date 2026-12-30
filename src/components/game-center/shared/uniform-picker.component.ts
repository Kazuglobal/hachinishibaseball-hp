import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { GameSettings } from './game-settings';
import { UNIFORMS, type HomeUniform } from './uniform-preference';
import { UniformShirtComponent } from './uniform-shirt.component';

@Component({
  selector: 'app-uniform-picker',
  standalone: true,
  imports: [UniformShirtComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="group" aria-label="八戸西のユニフォーム" [attr.data-mode]="mode()">
      <div class="heading">
        <strong>八戸西のユニフォーム</strong>
        @if (mode() !== 'drill') {
          <button type="button" aria-haspopup="dialog" (click)="preview.emit()"
            [attr.aria-label]="mode()==='match' ? '八戸西のユニフォームを3Dで見る' : '3Dで見る'">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10"/></svg>
            3Dで見る
          </button>
        }
      </div>
      <div class="uniform-options">
        @for (kit of uniforms; track kit.id) {
          <label class="uniform-option" [class.selected]="settings.uniform() === kit.id">
            <input type="radio" name="baseball-uniform" [value]="kit.id" [attr.aria-label]="kit.name"
              [checked]="settings.uniform() === kit.id" (change)="choose(kit.id)">
            <app-uniform-shirt [kit]="kit.id" />
            <span>
              <span class="kit-name">{{kit.name}}</span>
              @if (mode()==='center') { <small>{{kit.description}}</small> }
            </span>
          </label>
        }
      </div>
    </div>
  `,
  styleUrl: './uniform-picker.component.css',
})
export class UniformPickerComponent {
  readonly mode = input<'center' | 'match' | 'drill'>('drill');
  readonly preview = output<void>();
  readonly changed = output<void>();
  readonly settings = inject(GameSettings);
  readonly uniforms = UNIFORMS;

  choose(kit: HomeUniform) {
    this.settings.chooseUniform(kit);
    this.changed.emit();
  }
}
