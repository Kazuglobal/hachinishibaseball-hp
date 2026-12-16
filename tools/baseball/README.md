# 晴天の学校グラウンド：照明の再生成

C++17 のオフライン処理。ゲームは同梱した色データのみを読み込み、端末に
コンパイラ・GPU 拡張・追加通信を要求しません。既存の Canvas 2D 描画用で、
実行時の 3D レイトレーシングや HDR ディスプレイ出力ではありません。

リポジトリのルートで再生成・比較：

    c++ -std=c++17 -O3 -Wall -Wextra -pedantic tools/baseball/bake-light.cpp -o /tmp/bake-baseball-light
    /tmp/bake-baseball-light --test
    /tmp/bake-baseball-light > /tmp/ballpark-light.generated.ts
    diff -u src/components/game-center/shared/ballpark-light.generated.ts /tmp/ballpark-light.generated.ts

色や光源を調整した場合は、差分と打撃・投球・守備の画面を確認してから
生成物を src/components/game-center/shared/ballpark-light.generated.ts にコピーします。

- 実際のグラウンドを測光したものではなく、乾いた土・やや黄味のある芝・細長い落葉樹を近似した模型です。天球は青空、主光源は約43度の高さの太陽です。
  本塁、マウンド、外野の各地点で、法線ごとに固定シードの余弦重み付き
  32,768 サンプルを計算。直射光の遮蔽判定と天空光に加え、拡散反射を最大
  2 回追跡します。ボールのハイライト、布のしわの遮蔽、遠景の霞は演出用の近似です。
- 放射輝度は相対値。1 を超える線形 RGB を保持したまま光を積算し、
  出力時に x / (x + 0.50) で圧縮、最後に sRGB 変換します。
- ball / cloth は明部から暗部、turf / clay は遠景から手前の順。
  keyX は画面上の光源の左右。投球は逆方向からの中継カメラです。
- --test で太陽の遮蔽、ハイライトの階調、0・1・2 バウンスの違い、
  青空から樹影に入る光、土と芝からの反射色、半球サンプリングの向きを検証します。

原理の参照：Pharr, Jakob & Humphreys, *Physically Based Rendering*, 4th ed.
[Diffuse Reflection](https://pbr-book.org/4ed/Reflection_Models/Diffuse_Reflection) /
[A Simple Path Tracer](https://pbr-book.org/4ed/Light_Transport_I_Surface_Reflection/A_Simple_Path_Tracer)。
ソースは本作のための独自実装で、外部モデル・HDRI の再配布はありません。
