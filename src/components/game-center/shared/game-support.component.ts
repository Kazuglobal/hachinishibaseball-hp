import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-game-support',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="support" aria-label="八戸西高校野球部への任意の支援">
      <p class="eyebrow">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.5"/>
          <path d="M5 7c4 3.2 4 6.8 0 10m14-10c-4 3.2-4 6.8 0 10M6 9l2-1M7 12l2-1m-3 4 2 1M18 9l-2-1m1 4-2-1m3 4-2 1"
            stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>
        </svg>
        現役への応援・任意
      </p>
      <h3>八戸西の練習を、1球から応援。</h3>
      <p class="details">1球500円から練習球を支援できます。記念ボールは名前入りのデジタル画像です。</p>
      <a [href]="supportUrl" target="_blank" rel="noopener noreferrer">
        記念ボール寄付の詳細<span class="sr-only">（公式サイト、新しいタブ）</span>
        <span aria-hidden="true">↗</span>
      </a>
    </aside>
  `,
  styles: [`
    :host { display: block; margin-top: 1.125rem; }
    .support {
      padding: .9rem 1rem .65rem;
      border: 1px solid #e9bf6e55; border-radius: .85rem;
      background: linear-gradient(112deg, #18283a, #142130);
      color: #f6f8fb; text-align: left;
    }
    .eyebrow {
      display: flex; align-items: center; gap: .38rem;
      margin: 0 0 .35rem; color: #ffe0a1;
      font-size: .75rem; font-weight: 700; letter-spacing: .04em;
    }
    h3 { font-size: 1rem; font-weight: 750; margin: 0; line-height: 1.4; }
    .details { color: #d5dfe8; font-size: .8125rem; line-height: 1.6; margin: .34rem 0 .2rem; }
    a {
      display: inline-flex; align-items: center; gap: .55rem;
      min-height: 44px; font-size: .875rem; font-weight: 700; color: #ffe0a1;
      text-decoration: underline; text-underline-offset: 4px;
    }
    a:hover { color: #fff5e0; }
    a:focus-visible { outline: 2px solid #ffe0a1; outline-offset: .25rem; border-radius: .15rem; }
  `]
})
export class GameSupportComponent {
  // Use the existing official information page, never a checkout URL, even in previews.
  readonly supportUrl = 'https://hachinohenishibaseball.com/cheer';
}
