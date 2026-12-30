import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { KitViewerComponent } from './kit-viewer.component';
import type { PlayerSubject } from './three-d/kit-view';
import { GameSettings } from './game-settings';
import { UNIFORMS, type HomeUniform } from './uniform-preference';
import { UniformShirtComponent } from './uniform-shirt.component';

@Component({
  selector: 'app-uniform-picker',
  standalone: true,
  imports: [UniformShirtComponent, KitViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="group" [attr.aria-label]="heading()" [attr.data-mode]="mode()">
      <div class="heading">
        <strong>{{heading()}}</strong>
        @if (mode() !== 'pause' && mode() !== 'restart') {
          <button type="button" aria-haspopup="dialog" (click)="openPreview()"
            [attr.aria-label]="mode()==='center' ? '3Dで見る' : '八戸西のユニフォームを3Dで見る'">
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
    @if (mode()==='drill') {
      <dialog #viewer aria-label="八戸西のユニフォーム" (close)="viewing.set(false)" (keydown)="$event.stopPropagation()">
        <header>
          <strong>八戸西のユニフォーム</strong>
          <button type="button" aria-label="閉じる" (click)="viewer.close()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>
          </button>
        </header>
        @defer (when viewing()) {
          @if (viewing()) {
            <app-kit-viewer [drill]="subject()" [kit]="settings.uniform()" (picked)="choose($event)" />
          }
        } @loading {
          <p role="status">ユニフォームを読み込んでいます…</p>
        } @error {
          <p role="status">3D表示を読み込めませんでした。閉じて選択できます。</p>
        }
      </dialog>
    }
  `,
  styleUrl: './uniform-picker.component.css',
})
export class UniformPickerComponent {
  readonly mode = input<'center' | 'match' | 'drill' | 'pause' | 'restart'>('drill');
  readonly subject = input<PlayerSubject>('pitcher');
  readonly heading = computed(() => this.mode() === 'restart' ? '次のプレイのユニフォーム' : '八戸西のユニフォーム');
  readonly viewing = signal(false);
  private readonly viewer = viewChild<ElementRef<HTMLDialogElement>>('viewer');
  readonly preview = output<void>();
  readonly changed = output<void>();
  readonly settings = inject(GameSettings);
  readonly uniforms = UNIFORMS;

  openPreview() {
    const dialog = this.viewer()?.nativeElement;
    if (!dialog) return this.preview.emit();
    dialog.showModal();
    this.viewing.set(true);
  }

  choose(kit: HomeUniform) {
    this.settings.chooseUniform(kit);
    this.changed.emit();
  }
}
