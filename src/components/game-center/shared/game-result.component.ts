import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, inject, Input, Output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { UniformPickerComponent } from './uniform-picker.component';
import { GameSettings } from './game-settings';
import { GameSupportComponent } from './game-support.component';

export interface ResultStat {
  label: string;
  value: number | string;
  unit?: string;
  icon: 'glove' | 'ball' | 'flame' | 'bat' | 'target';
  gauge?: number;
}

@Component({
  selector: 'app-game-result',
  standalone: true,
  imports: [DecimalPipe, RouterLink, GameSupportComponent, UniformPickerComponent],
  templateUrl: './game-result.component.html',
  styleUrl: './game-result.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameResultComponent {
  readonly venue=inject(GameSettings).venue;
  @Input({ required: true }) score!: number;
  @Input({ required: true }) stats!: readonly ResultStat[];
  @Input({ required: true }) game!: string;
  @Input() stripLabel = '';
  @Input() stripValue: string | number = '';
  @Input() stripUnit = '';
  @Input() nickname = '';
  @Input() saving = false;
  @Input() saved = false;
  @Input() rank = 0;
  @Input() error: string | null = null;
  @Input() replay = false;
  @Output() readonly nicknameChange = new EventEmitter<string>();
  @Output() readonly registerScore = new EventEmitter<void>();
  @Output() readonly uniformChange = new EventEmitter<void>();
  @Output() readonly restart = new EventEmitter<void>();
  @Output() readonly repeat = new EventEmitter<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  constructor() {
    afterNextRender(() => {
      const result = this.host.nativeElement.querySelector<HTMLElement>('.result-screen');
      result?.focus({preventScroll:true});
      result?.scrollIntoView({block:'start',behavior:'instant'});
    });
  }

  number(value: number | string): boolean { return typeof value === 'number'; }
  submit(event: Event): void {
    event.preventDefault();
    if (!this.saving && !this.saved) this.registerScore.emit();
  }
}
