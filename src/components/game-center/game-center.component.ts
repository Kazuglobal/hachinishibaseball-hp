import { Component, ChangeDetectionStrategy, signal, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { GameScoreService, GameType } from '../../services/game-score.service';
import { SEOService } from '../../services/seo.service';
import { UNIFORMS, readUniformPreference, saveUniformPreference, type UniformId } from './shared/uniform-preference';
import { CLASSIC_PINSTRIPE_MARK, NISHI_GLYPHS, NISHI_OFFSETS } from './shared/photo-uniform-mark';
import { GameSettings } from './shared/game-settings';
import { GamePhotoComponent, type GamePhoto } from './shared/game-photo.component';
import { KitViewerComponent } from './shared/kit-viewer.component';
import { VenuePickerComponent } from './shared/venue-picker.component';
import { RankingBoardComponent } from './shared/ranking-board/ranking-board.component';

interface GameInfo {
  id: string;
  type: GameType;
  title: string;
  subtitle: string;
  description: string;
  thumbnail: GamePhoto;
  route: string;
  color: string;
  role: string;
  instructions: string;
}

@Component({
  selector: 'app-game-center',
  standalone: true,
  imports: [CommonModule, RouterLink, RankingBoardComponent, VenuePickerComponent, GamePhotoComponent, KitViewerComponent],
  templateUrl: './game-center.component.html',
  styleUrl: './game-center.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameCenterComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private seoService = inject(SEOService);
  gameScoreService = inject(GameScoreService);

  selectedRankingGame = signal<GameType>('homerun');
  readonly settings = inject(GameSettings);
  readonly uniforms = UNIFORMS;
  readonly previewOpen = signal<'park'|'pitcher'|null>(null);
  readonly photoUniformMark = CLASSIC_PINSTRIPE_MARK;
  readonly letters = NISHI_GLYPHS.map((d, i) => ({ d, x:NISHI_OFFSETS[i], y:[.8,.22,0,.22,.8][i] }));
  readonly selectedUniform = signal<UniformId>(readUniformPreference());

  selectUniform(id: UniformId): void {
    saveUniformPreference(id);
    this.selectedUniform.set(id);
  }

  games: GameInfo[] = [
    {
      id: 'homerun',
      type: 'homerun',
      title: 'ホームランチャレンジ',
      subtitle: 'HOMERUN CHALLENGE',
      description: '球を見極め、フェンスを越えろ。',
      thumbnail: 'hitter',
      route: '/game/homerun',
      color: 'batting',
      role: '打撃',
      instructions: '5打席'
    },
    {
      id: 'pitching',
      type: 'pitching',
      title: 'ストライクピッチング',
      subtitle: 'STRIKE PITCHING',
      description: '6つの球種で、無失点を狙え。',
      thumbnail: 'pitcher',
      route: '/game/pitching',
      color: 'pitching',
      role: '投球',
      instructions: '1イニング'
    },
    {
      id: 'catch',
      type: 'catch',
      title: '守備キャッチ',
      subtitle: 'CATCH FLY',
      description: '落下点を読んで、好捕を決めろ。',
      thumbnail: 'fielder',
      route: '/game/catch',
      color: 'fielding',
      role: '守備',
      instructions: '12球'
    }
  ];

  clearVenueLink(): void {
    if (this.route.snapshot.queryParamMap.has('venue')) {
      void this.router.navigate([], {
        relativeTo:this.route, queryParams:{venue:null}, queryParamsHandling:'merge',
        replaceUrl:true, preserveFragment:true,
      });
    }
  }

  ngOnInit(): void {
    // A shared link picks the stadium for this visit. Only manual choices
    // in the venue picker write to the player's local preference.
    const venue = this.route.snapshot.queryParamMap.get('venue');
    if (venue==='koshien' || venue==='school') this.settings.venue.set(venue);

    this.seoService.updateSEO({
      title: 'ゲームセンター | 八戸西高校 野球部OB会',
      description: '八戸西を操作して1回・3回・9回の対CPU戦をプレー。打撃・投球・外野守備の3つのミニゲームも、甲子園と学校グラウンドで楽しめます。',
      keywords: '八戸西高校,野球部,OB会,野球ゲーム,ミニゲーム,ホームラン,ピッチング',
      url: 'https://hachinohenishibaseball.com/game'
    });
  }

  selectRankingGame(gameType: GameType): void {
    this.selectedRankingGame.set(gameType);
  }
}
