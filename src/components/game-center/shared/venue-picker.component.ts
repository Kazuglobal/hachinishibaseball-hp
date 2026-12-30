import { ChangeDetectionStrategy, Component, EventEmitter, inject, Output } from '@angular/core';
import { GameSettings, type SelectableVenue } from './game-settings';

@Component({
  selector: 'app-venue-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="group" aria-label="球場" class="venues">
      <button type="button" [attr.aria-pressed]="settings.venue() === 'koshien'" (click)="choose('koshien')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 11v5c0 5 20 5 20 0v-5M6 9V3l4 1.5L6 6M17 9V4l4 1.5L17 7"/>
          <ellipse cx="12" cy="11.5" rx="10" ry="3.5"/><path d="M7 12.7q5-2.8 10 0"/>
        </svg>
        甲子園
      </button>
      <button type="button" [attr.aria-pressed]="settings.venue() === 'school'" (click)="choose('school')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/></svg>
        学校グラウンド
      </button>
    </div>
  `,
  styles: [`
    :host{display:block}
    .venues{display:grid;grid-template-columns: .84fr 1.16fr;gap:4px}
    button{min-height:44px;display:flex;align-items:center;justify-content:center;gap:.4rem;touch-action:manipulation;
      border-radius:5px;border:1px solid #89acd04f;color:#c4d6e9;background:#081932;
      font-size:clamp(.74rem,3vw,.84rem);font-weight:750;white-space:nowrap}
    button[aria-pressed=true]{background:linear-gradient(#1e5389,#0c325f);box-shadow:inset 0 1px #ffffff3d;
      color:white;border-color:#6bbfff}
    svg{height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    button[aria-pressed=true] svg{color:#ffda81}
    button:focus-visible{outline:3px solid #ffdf87;outline-offset:2px}
    @media(hover:hover){button:hover{border-color:#c8e7ff}}
  `],
})
export class VenuePickerComponent {
  readonly settings = inject(GameSettings);
  @Output() readonly venueChange = new EventEmitter<SelectableVenue>();

  choose(venue: SelectableVenue) {
    if (venue === this.settings.venue()) return;
    this.settings.chooseVenue(venue);
    this.venueChange.emit(venue);
  }
}
