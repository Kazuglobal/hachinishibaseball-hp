import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { GameSettings } from './game-settings';
import { CLASSIC_PINSTRIPE_MARK } from './photo-uniform-mark';

export type GamePhoto='matchup'|'hitter'|'pitcher'|'fielder';

/** The artwork has a different crop on narrow screens. Applying the same
 * cover rule to the two layers keeps the badge registered to the fabric. */
@Component({
  selector:'app-game-photo',
  standalone:true,
  changeDetection:ChangeDetectionStrategy.OnPush,
  host:{'[style.background-image]':'helmetLayer()'},
  template:`
    <img [src]="file()" alt="" [width]="wide()?1680:832" [height]="wide()?560:832"
      [class.enji-matchup]="wide() && enji()"
      [attr.fetchpriority]="wide()?'high':'auto'">
    <svg aria-hidden="true" focusable="false" [attr.viewBox]="wide()?'0 0 2172 724':'0 0 1254 1254'"
      preserveAspectRatio="xMidYMin slice">
      @if (shot()==='hitter') {
        <path class="shell" [attr.d]="mark" transform="matrix(6.66 -1.02 1.84 6.93 681 105)"/>
      }
      @if (wide()) {
        <path class="shell" [attr.d]="mark" transform="matrix(5.75 .36 1.31 7.46 480 113)"/>
        @if (enji()) {
          <path class="cap" [attr.d]="mark" transform="matrix(5.5 -.3 -1.5 6.5 1788 104)"/>
        }
      } @else if (!enji()) {
        @switch(shot()){
          @case ('hitter'){
            <clipPath id="hitter-cloth">
              <path d="M496 524H643L614 552 569 605 531 664 517 693H496Z"/>
            </clipPath>
            <g clip-path="url(#hitter-cloth)">
              <path class="jersey" [attr.d]="mark" transform="matrix(10.9 -1 -1.6 13 620 644)"/>
            </g>
          }
          @case ('pitcher'){
            <path class="cap" [attr.d]="mark" transform="matrix(7.5 0 0 6.16 629 66)"/>
            <clipPath id="pitcher-cloth">
              <path d="M500 470H813V575L743 580 699 598 659 636 627 687 605 742 595 870H500Z"/>
            </clipPath>
            <g clip-path="url(#pitcher-cloth)">
              <path class="jersey" [attr.d]="mark" transform="matrix(13 1.33 -3.6 14.25 681 664)"/>
            </g>
          }
          @case ('fielder'){
            <path class="cap" [attr.d]="mark" transform="matrix(3.78 -1.93 1.76 2.61 563 308)"/>
            <path class="jersey" [attr.d]="mark" transform="matrix(10.86 -2.3 .13 12.13 620 777)"/>
          }
        }
      }
    </svg>
  `,
  styles:[`
    :host,img,svg{position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none}
    :host{container-type:size;overflow:hidden;background-position:center top;background-size:cover}
    img{object-fit:cover;object-position:center top}
    /* The two 1680 × 560 plates share the same pose. Leave the navy helmet
       visible beneath the enji shirt and gloves, even while images load. */
    .enji-matchup {
      inset:0 auto auto 50%;transform:translateX(-50%);width:max(100cqw,300cqh);max-width:none;height:auto;
      clip-path:polygon(0 0,5.4% 0,5.4% 45%,9% 54%,14% 54%,16.8% 46%,17% 34%,22% 32%,
        24.5% 33%,24.5% 40%,30% 40%,30% 0,100% 0,100% 100%,0 100%);
    }
    .shell,.cap{fill:#fffdf1;stroke:#081123;stroke-width:.88;paint-order:stroke;
      filter:drop-shadow(0 .27px .26px #000a)}
    .shell{fill:#fbeaca;stroke-width:1.35}
    .jersey{fill:#101c38;opacity:.96}
  `],
})
export class GamePhotoComponent {
  readonly shot=input.required<GamePhoto>();
  private readonly settings=inject(GameSettings);
  readonly school=computed(()=>this.settings.venue()==='school');
  readonly wide=computed(()=>this.shot()==='matchup');
  readonly enji=computed(()=>this.settings.uniform()==='gray-red');
  private readonly base=computed(()=>'assets/images/game/'+(this.school()?'school-':'koshien-')+this.shot());
  readonly file=computed(()=>this.base()+(this.enji()?'-enji':'')+'.webp');
  readonly helmetLayer=computed(()=>this.wide() && this.enji() ? 'url("'+this.base()+'.webp")' : null);
  readonly mark=CLASSIC_PINSTRIPE_MARK;
}
