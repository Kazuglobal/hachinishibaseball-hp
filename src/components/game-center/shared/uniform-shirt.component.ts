import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CLASSIC_PINSTRIPE_MARK, NISHI_GLYPHS, NISHI_OFFSETS } from './photo-uniform-mark';
import { HACHI, ICHIKO, KODAI, SEIAI } from './rival-lettering';
import { KOMARU_LETTERS, MARUTA_A } from './rival-uniform';
import type { UniformId } from './uniform-preference';

@Component({
  selector:'app-uniform-shirt',
  standalone:true,
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
    <svg aria-hidden="true" [attr.data-kit]="kit()" viewBox="0 0 86 76" focusable="false">
      <path fill="currentColor" d="m18 22 11 5-14 28-11-5zm50 0-11 5 14 28 11-5z"/>
      <path class="fabric" d="M34 3H52L67 8 85 30 70 41 64 34V72Q43 76 22 72V34L16 41 1 30 19 8Z"/>
      <path fill="#001931" opacity=".14" d="M22 34 19 12 26 30 30 71 22 72V34L16 41 3 31ZM64 34 67 12 60 30 56 71 64 72V34L70 41 83 31Z"/>
      @if (kit() === 'classic-pinstripe') {
        <path stroke="currentColor" stroke-width=".95" opacity=".7"
          d="M7 24V34M12 18V37M17 11V39M22 7V72M27 6V73M32 4V73M37 4V73M42 4V73M47 4V73M52 3V73M57 5V73M62 6V72M67 8V37M72 14V39M77 20V36M82 27V32"/>
        <path [attr.d]="photoUniformMark" fill="currentColor" transform="translate(53 30) scale(1.28)"/>
      } @else if (kit() === 'gray-red') {
        <path stroke="currentColor" stroke-width="3" d="M4 27 18 38M82 27 68 38"/>
        <g fill="currentColor" stroke="#fff" stroke-width=".85" paint-order="stroke" transform="translate(24.2 25)">
          @for (letter of letters; track letter.x) {
            <path [attr.d]="letter.d" [attr.transform]="'translate(' + letter.x + ' ' + letter.y + ')'"/>
          }
        </g>
      } @else if (kit() === 'maruta') {
        <g fill="#11152b" stroke="#c69c40" paint-order="stroke" transform="translate(53 30)">
          <path [attr.d]="marutaA" stroke-width="6" transform="scale(.137)" fill-rule="evenodd"/>
          <text y="10" font-family="Arial,sans-serif" font-size="4.5" font-weight="900" text-anchor="middle" stroke-width=".4">YAMADA</text>
        </g>
      } @else if (kit() === 'komaru') {
        <g fill="#11152b" stroke="#d6a650" stroke-width="6" paint-order="stroke" transform="translate(24 23) scale(.15 .135)">
          @for (glyph of komaru; track glyph.x) {
            <path [attr.d]="glyph.d" [attr.transform]="'translate(' + glyph.x + ' ' + glyph.y + ')'" fill-rule="evenodd"/>
          }
        </g>
      } @else if (kit() === 'ichiko') {
        <path stroke="#20223f" stroke-width="1.3" d="M4 27 18 38M82 27 68 38"/>
        <path stroke="#bc3336" stroke-width=".6" d="M5 26 19 37M81 26 67 37"/>
        <path [attr.d]="hachi" fill="#c52635" transform="translate(70 24) rotate(-38) scale(.064)"/>
        <g fill="#121632" stroke="#b33735" stroke-width="4" paint-order="stroke" fill-rule="evenodd" transform="translate(43 32) scale(.144)">
          @for (glyph of kodai; track glyph.x) {
            <path [attr.d]="glyph.d" [attr.transform]="'translate(' + glyph.x + ' ' + glyph.y + ') scale(1 ' + glyph.sy + ')'"/>
          }
          <g fill="#731827" stroke="#221427" transform="translate(4 35) scale(.42 .44)">
            @for (glyph of ichiko; track glyph.x) {
              <path [attr.d]="glyph.d" [attr.transform]="'translate(' + glyph.x + ' 0)'"/>
            }
          </g>
        </g>
      } @else if (kit() === 'seiai') {
        <g fill="#110f29" transform="translate(43 22) scale(.15 .16)">
          @for (glyph of seiai; track glyph.x) {
            <g [attr.transform]="'translate(' + glyph.x + ' 0)'">
              @for (stroke of glyph.strokes; track stroke) {
                <path [attr.d]="stroke"/>
              }
            </g>
          }
        </g>
      } @else {
        <text x="43" y="49" fill="currentColor" text-anchor="middle" font-size="30" font-weight="900">8</text>
      }
      <path fill="currentColor" d="M33 3Q43 0 53 3Q54 9 43 15Q32 9 33 3"/>
      <path fill="none" stroke="currentColor" stroke-width="1.1" opacity=".28" d="M45 14V22M45 38V74"/>
    </svg>
  `,
  styles:[`
    :host {display:block;pointer-events:none;filter:drop-shadow(0 3px 3px #041123a8)}
    svg {display:block;width:100%;height:100%;color:#152b4b}
    .fabric {fill:#fffefa}
    [data-kit=gray-red] {color:#9d1938}
    [data-kit=gray-red] .fabric {fill:#d1d4d8}
    [data-kit=maruta] .fabric {fill:#bdc7d1}
    [data-kit=komaru] {color:#161b38}
    [data-kit=komaru] .fabric {fill:#f5efe0}
    [data-kit=ichiko] {color:#15223f}
    [data-kit=ichiko] .fabric {fill:#d1d4da}
    [data-kit=seiai] {color:#111932}
    [data-kit=seiai] .fabric {fill:#f9f7ef}
  `],
})
export class UniformShirtComponent {
  readonly kit=input.required<UniformId>();
  readonly photoUniformMark=CLASSIC_PINSTRIPE_MARK;
  readonly letters=NISHI_GLYPHS.map((d,i)=>({d,x:NISHI_OFFSETS[i],y:[.8,.22,0,.22,.8][i]}));
  readonly marutaA=MARUTA_A;
  readonly komaru=KOMARU_LETTERS;
  readonly hachi=HACHI;
  readonly kodai=KODAI;
  readonly ichiko=ICHIKO;
  readonly seiai=SEIAI;
}
