import { Component, ChangeDetectionStrategy, signal, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { GameScoreService, GameType } from '../../services/game-score.service';
import { SEOService } from '../../services/seo.service';
import { UNIFORMS, readUniformPreference, saveUniformPreference, type UniformId } from './shared/uniform-preference';
import { CLASSIC_PINSTRIPE_MARK } from './shared/photo-uniform-mark';
import { RankingBoardComponent } from './shared/ranking-board/ranking-board.component';

interface GameInfo {
  id: string;
  type: GameType;
  title: string;
  subtitle: string;
  description: string;
  thumbnail: string;
  route: string;
  color: string;
  role: string;
  instructions: string;
}

@Component({
  selector: 'app-game-center',
  standalone: true,
  imports: [CommonModule, RouterLink, RankingBoardComponent],
  templateUrl: './game-center.component.html',
  styleUrl: './game-center.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameCenterComponent implements OnInit {
  private seoService = inject(SEOService);
  gameScoreService = inject(GameScoreService);

  selectedRankingGame = signal<GameType>('homerun');
  readonly uniforms = UNIFORMS;
  readonly photoUniformMark = CLASSIC_PINSTRIPE_MARK;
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
      description: '球速と曲がりを見極め、芯でとらえる。5打席で柵越えを狙おう。',
      thumbnail: 'assets/images/homerun-card.webp',
      route: '/game/homerun',
      color: 'batting',
      role: '打撃',
      instructions: '球を見てスイング'
    },
    {
      id: 'pitching',
      type: 'pitching',
      title: 'ストライクピッチング',
      subtitle: 'STRIKE PITCHING',
      description: '球種とコースを組み合わせ、打者を打ち取る。',
      thumbnail: 'assets/images/piching-card.webp',
      route: '/game/pitching',
      color: 'pitching',
      role: '投球',
      instructions: 'コースを選んで投球'
    },
    {
      id: 'catch',
      type: 'catch',
      title: '守備キャッチ',
      subtitle: 'CATCH FLY',
      description: '打球を追い、グラブに収める。外野手の一歩目が勝負。',
      thumbnail: 'assets/images/catch-card.webp',
      route: '/game/catch',
      color: 'fielding',
      role: '守備',
      instructions: '落下点まで走って捕球'
    }
  ];

  ngOnInit(): void {
    this.seoService.updateSEO({
      title: 'ゲームセンター | 八戸西高校 野球部OB会',
      description: '八戸西高校野球部OB会公式サイトの野球ミニゲーム集。実際の野球の物理とルールを再現したホームランチャレンジ、ストライクピッチング、守備キャッチの3種類で遊ぼう！',
      keywords: '八戸西高校,野球部,OB会,野球ゲーム,ミニゲーム,ホームラン,ピッチング',
      url: 'https://hachinohenishibaseball.com/game'
    });
  }

  selectRankingGame(gameType: GameType): void {
    this.selectedRankingGame.set(gameType);
  }
}
