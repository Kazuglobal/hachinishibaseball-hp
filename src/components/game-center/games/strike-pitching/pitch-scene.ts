import { clamp } from '../../shared/baseball-physics';
import { SWING_MS, WINDUP_MS } from './pitch-model';

type Surface = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
const TAU = Math.PI * 2;
const white = '#fffdf0', navy = '#122740', ink = '#0b1728', blue = '#285181';
const leather = '#a95122', skin = '#e8a677';
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (t: number) => (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;

/** 放送カメラの絵作り。描画座標は 480×360 を基準に拡縮。 */
export class PitchScene {
  constructor(private c: Surface) {}

  private oval(x: number, y: number, rx: number, ry: number, color: Paint, angle = 0): void {
    const c = this.c;
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, rx, ry, angle, 0, TAU);
    c.fill();
  }

  private stroke(color: Paint, width: number, ...xy: number[]): void {
    const c = this.c;
    c.beginPath();
    c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }

  private poly(color: Paint, ...xy: number[]): void {
    const c = this.c;
    c.beginPath();
    c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }

  private gradient(top: number, bottom: number, ...colors: string[]): CanvasGradient {
    const g = this.c.createLinearGradient(0, top, 0, bottom);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }

  /** 外野席・バックネット・土の粒を再描画しない。乱数は試合展開と独立。 */
  stadium(): void {
    const c = this.c;
    let seed = 107;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    c.fillStyle = this.gradient(0, 100, '#102852', '#674e84', '#ffad81');
    c.fillRect(0, 0, 480, 360);
    for (let i = 0; i < 60; i++) {
      const x = rand() * 480, y = 12 + rand() * 49;
      this.oval(x, y, 5 + rand() * 55, 0.4 + rand() * 2, 'rgba(255,182,148,.09)', -.035);
    }
    for (let i = 0; i < 55; i++) {
      const x = rand() * 480, y = 49 + rand() * 24;
      c.fillStyle = '#293553';
      c.fillRect(x, y, 10 + rand() * 25, 44);
      for (let k = 0; k < 4; k++) {
        c.fillStyle = rand() > .6 ? '#f1b676' : '#485573';
        c.fillRect(x + 3 + k * 3, y + 5, 1.5, 2);
      }
    }
    for (const x of [132, 353]) {
      this.stroke('#445468', 5, x, 32, x, 80);
      c.fillStyle = '#22374a';
      c.fillRect(x - 19, 20, 38, 16);
      for (let i = 0; i < 24; i++) {
        this.oval(x - 15.5 + (i % 8) * 4.5, 23.5 + Math.floor(i / 8) * 4.5, 1.9, 1.9, white);
      }
      const halo = c.createRadialGradient(x, 28, 6, x, 28, 50);
      halo.addColorStop(0, 'rgba(255,255,220,.64)');
      halo.addColorStop(1, 'rgba(179,221,255,0)');
      this.oval(x, 28, 50, 50, halo);
    }
    c.fillStyle = navy;
    c.fillRect(0, 72, 480, 124);
    c.fillStyle = '#91a6b7';
    c.fillRect(0, 71, 480, 1.5);
    for (let row = 0; row < 8; row++) {
      const y = 75 + row * 9;
      c.fillStyle = '#35475c';
      c.fillRect(0, y, 480, 3);
      for (let x = 0; x < 480; x += 6) {
        if (Math.abs(x - 103) < 6 || Math.abs(x - 369) < 6 || rand() < .13) continue;
        const px = x + rand() * 4, py = y + rand() * 3;
        this.oval(px, py + 4, 3.8, 4, ['#98bdd2', '#4f6c8e', '#475775', '#d48762', '#dbc57c', '#bfc5c8'][Math.floor(rand() * 6)]);
        this.oval(px, py, 2.4, 2.8, rand() < .6 ? '#192740' : '#e3ae99');
      }
    }
    c.fillStyle = 'rgba(14,32,47,.48)';
    c.fillRect(0, 73, 480, 75);
    for (let x = 0; x <= 480; x += 12) {
      this.stroke('rgba(17,28,43,.22)', .75, x, 17, x, 153);
    }
    for (let y = 19; y < 145; y += 9) this.stroke('rgba(17,28,43,.16)', .55, 0, y, 480, y);
    c.fillStyle = this.gradient(145, 193, '#1d5560', '#103947', '#0e2a36');
    c.fillRect(0, 145, 480, 47);
    for (let x = 0; x < 480; x += 40) this.stroke('#204955', .85, x, 145, x, 192);
    this.stroke('#ebc278', 3, 0, 145, 480, 145);
    c.font = 'italic 900 13px Arial';
    c.textAlign = 'center';
    c.fillStyle = 'rgba(230,249,244,.68)';
    c.fillText('HACHINOHE NISHI', 128, 173);
    c.fillText('BASEBALL', 421, 173);
    c.fillStyle = this.gradient(192, 360, '#226657', '#509357', '#24725a');
    c.fillRect(0, 192, 480, 168);
    for (const y of [194, 209, 226, 251, 286, 329]) {
      c.fillStyle = 'rgba(186,199,116,.12)';
      c.fillRect(0, y, 480, (y - 178) / 5);
    }
    c.save();
    c.beginPath();
    c.ellipse(240, 286, 389, 61, 0, 0, TAU);
    c.clip();
    c.fillStyle = this.gradient(225, 347, '#92543b', '#bf8056', '#d19c67');
    c.fillRect(0, 223, 480, 130);
    for (let i = 0; i < 2900; i++) {
      const x = rand() * 480, y = 225 + rand() * 123;
      c.fillStyle = rand() > .5 ? 'rgba(255,230,157,.22)' : 'rgba(47,29,16,.14)';
      c.fillRect(x, y, 1 + rand() * 2, .4 + rand());
    }
    c.restore();
    for (const side of [-1, 1]) {
      c.save();
      c.translate(240, 276);
      c.scale(side, 1);
      this.stroke('rgba(255,248,226,.79)', 1.7, 42, -10, 180, -10, 193, 12, 45, 12, 42, -10);
      this.stroke('rgba(255,248,226,.74)', 2.4, 190, 14, 250, 19);
      this.oval(88, 3, 48, 6, 'rgba(78,48,31,.16)');
      c.restore();
    }
    // 本塁は投手側が平ら。先端は捕手側。
    this.poly('#77513c', 213, 280, 267, 280, 266, 275, 240, 271, 214, 275);
    this.poly('#fff7db', 214, 278, 266, 278, 266, 274, 240, 270, 214, 274);
    this.oval(243, 266, 76, 7, 'rgba(33,16,15,.32)');
    this.oval(326, 278, 59, 6, 'rgba(33,16,15,.29)');
    const shade = c.createRadialGradient(240, 190, 90, 240, 190, 298);
    shade.addColorStop(0, 'rgba(2,15,35,0)');
    shade.addColorStop(1, 'rgba(2,15,35,.36)');
    c.fillStyle = shade;
    c.fillRect(0, 0, 480, 360);
  }

  private mask(x: number, y: number, color: string): void {
    const c = this.c;
    c.save();
    c.translate(x, y);
    this.oval(0, 0, 17, 21, ink);
    this.oval(0, -1, 15, 18, color);
    this.oval(0, 0, 13, 14, ink);
    this.oval(0, -1, 10, 7, skin);
    this.stroke(ink, 2, -7, -3, -3, -2);
    this.stroke(ink, 2, 7, -3, 3, -2);
    for (const l of [-10, 2, 7, 12]) this.stroke('#8f9eaa', 1.35, -13, l - 1, 0, l + 1, 13, l - 1);
    this.stroke('#c3d1d7', 1.4, -9, -9, -5, 15, 5, 15, 9, -9);
    this.stroke('#f6f5d4', 1, -10, -13, -6, -16, 2, -17);
    c.restore();
  }

  battery(x: number, y: number, recoil: number, idle: number): void {
    const c = this.c;
    c.save();
    c.lineCap = c.lineJoin = 'round';
    // 球審は捕手の肩越しにゾーンを見る。
    this.stroke('#21283b', 24, 182, 255, 189, 190, 220, 155, 267, 191, 289, 251);
    this.stroke('#121927', 11, 175, 257, 194, 256);
    this.stroke('#121927', 11, 279, 252, 298, 252);
    this.stroke('#293b4b', 12, 196, 115, 177, 148, 191, 187);
    this.stroke('#929ca7', 2, 180, 146, 190, 172);
    this.poly('#33495d', 193, 106, 220, 96, 249, 109, 246, 161, 201, 160);
    this.stroke('#8196a5', 2, 196, 112, 210, 103);
    this.stroke('#ffffff', 2, 200, 119, 209, 118);
    this.mask(216, 86 + idle * .5, '#344155');
    // 捕手の脚・レガース。
    for (const side of [-1, 1]) {
      c.save();
      c.translate(240, 265);
      c.scale(side, 1);
      this.stroke('#bfccdc', 22, 8, -52, 46, -63, 39, -11);
      this.stroke(white, 9, 15, -57, 43, -66);
      this.stroke(navy, 3, 15, -60, 41, -69);
      this.stroke(ink, 19, 45, -62, 39, -13);
      this.stroke('#32537b', 12, 44, -56, 39, -14);
      this.stroke('#6a92af', 2, 41, -50, 38, -21);
      this.oval(46, -61, 12, 13, navy);
      this.oval(45, -65, 9, 7, blue);
      this.stroke(ink, 12, 38, -7, 53, -5);
      this.stroke('#eae6d2', 2, 35, 0, 58, 0);
      c.restore();
    }
    const lean = clamp((x - 240) * .22, -11, 11);
    c.save();
    c.translate(240 + lean, idle);
    this.stroke(navy, 15, -26, 160, -39, 188, -22, 216);
    this.poly(white, -35, 149, -10, 139, 12, 139, 35, 149, 28, 174, 23, 214, -23, 214, -29, 174);
    this.poly(navy, -26, 149, -10, 145, 0, 154, 10, 145, 26, 149, 22, 204, 0, 221, -23, 204);
    for (let j = 0; j < 5; j++) this.stroke('#345479', 5, -17, 161 + j * 10, 0, 166 + j * 10, 17, 161 + j * 10);
    this.mask(0, 130, '#385988');
    c.restore();
    this.stroke(ink, 15, 269 + lean, 162, 271 + lean + (x - 240) * .33, 195, x, y + 7);
    this.stroke('#3e6480', 4, 269 + lean, 159, 271 + lean + (x - 240) * .33, 192, x, y + 3);
    c.translate(x, y + recoil);
    c.rotate((x - 240) / 110 - .33);
    this.oval(0, 1, 18, 21, '#512817');
    this.oval(0, -2, 17, 19, leather);
    this.oval(1, 2, 11, 12, '#623119');
    this.oval(-12, -1, 6, 14, '#cb7534', -.46);
    for (let i = 0; i < 7; i++) {
      c.rotate(.47);
      this.stroke('#edb46a', 1.4, -2, -17, 1, -14);
    }
    c.restore();
  }

  /** バットの芯が接触時刻で投球地点を通る。空振りは上を通過。 */
  batter(t: number, tx: number, ty: number, swing: boolean, missed: boolean, idle: number): void {
    const c = this.c;
    const load = ease((t + 360) / 210);
    const drive = swing ? ease((t + SWING_MS) / SWING_MS) : 0;
    const finish = swing ? ease(t / 230) : 0;
    const settle = ease((t - 500) / 320);
    const weight = (drive - .45 * load) * (1 - settle);
    const shift = -15 * weight;
    const center = 326 + shift;
    c.save();
    c.lineCap = c.lineJoin = 'round';
    for (const s of [-1, 1]) {
      const fx = 326 + s * 27, fy = 273 + s * 3 - (s < 0 ? (load - drive) * (1 - settle) * 9 : 0);
      const knee = center + s * 17 - 7 * weight;
      this.oval(fx - 4, 275 + s * 3, 18, 3.5, 'rgba(61,30,14,.32)');
      this.stroke(navy, 13, knee, 219, fx, fy - 6);
      this.stroke('#d13c38', 4, knee, 235, fx, fy - 17);
      this.stroke('#becada', 21, center + s * 8, 174, knee, 219, knee + s * 2, 229);
      this.stroke(white, 14, center + s * 8 - 2, 175, knee - 2, 215, knee + s * 2 - 2, 226);
      this.stroke('#b43833', 1.7, center + s * 17, 171, knee + s * 8, 212, knee + s * 9, 227);
      this.stroke(ink, 10, fx + 2, fy - 5, fx - 12, fy - 3);
      this.stroke(white, 2, fx + 6, fy, fx - 16, fy + 2);
    }
    c.save();
    c.translate(center, 173);
    c.rotate(-.12 - weight * .19);
    this.poly(this.gradient(-67, 1, white, '#e2e6e9', '#a9baca'), -23, -47, -21, -64, -7, -70, 23, -57, 16, 0, -17, 0);
    this.stroke('#9a3334', 2, -11, -67, -3, -56, -8, -18);
    this.stroke(ink, 6, -17, -2, 17, -2);
    this.stroke('#dca85c', 2, -8, -3, -4, -3);
    this.stroke('#883733', 12, -4, -68, -4, -78);
    this.oval(-8, -84, 14, 17, skin);
    this.poly('#c57f54', -19, -87, -26, -80, -19, -79);
    this.stroke('#472821', 2, -20, -86, -15, -85);
    this.stroke('#92492c', 1.5, -20, -76, -14, -76);
    this.oval(-6, -94, 18, 14, this.gradient(-108, -81, '#f67855', '#aa302e', '#611e2d'));
    this.stroke('#8e272a', 4, -32, -89, -6, -89);
    this.stroke('#f49b7b', 1.5, -17, -101, -12, -104, -5, -104);
    this.stroke('#271a19', 1.6, -20, -84, -15, -84);
    this.oval(-18, -83, 1, 1.3, '#261410');
    this.oval(3, -84, 7, 11, '#86202c');
    this.oval(4, -83, 2.6, 3, ink);
    c.restore();

    const handX = mix(mix(339, 293, drive), 310, finish);
    const handY = mix(mix(115 + idle, 142 + (ty - 180) * .4, drive), 115, finish);
    const tipX = mix(mix(374 + idle * 3, tx + (tx - handX) * .23, drive), 374, finish);
    const tipY = mix(mix(48, ty + (ty - handY) * .23 - (missed ? 22 : 0), drive), 80, finish)
      - 28 * Math.sin(drive * Math.PI) + 26 * Math.sin(finish * Math.PI);
    if (drive > 0 && finish < .8) {
      c.globalAlpha = .14;
      this.poly('#fff7d9', handX, handY, tipX, tipY, tipX + 27, tipY - 34);
      c.globalAlpha = 1;
    }
    this.stroke('#663624', 5, handX, handY, tipX, tipY);
    this.stroke('#d9a462', 3, handX, handY, tipX, tipY);
    this.stroke('#dcaa66', 8, mix(handX, tipX, .53), mix(handY, tipY, .53), tipX, tipY);
    this.stroke('#ffe7a9', 2, mix(handX, tipX, .53), mix(handY, tipY, .53) - 2, tipX, tipY - 2);
    this.stroke('#9f2933', 13, center - 16, 122, center - 24, 141, handX, handY);
    this.stroke('#a2b3c0', 17, center + 8, 119, center + 20, 136);
    this.stroke(white, 13, center + 7, 118, center + 18, 133);
    this.stroke('#c5393c', 13, center + 21, 138, handX + 5, handY + 4);
    this.stroke('#f2ddd1', 12, handX - 2, handY + 3, handX + 5, handY - 3);
    this.stroke(navy, 2, handX, handY + 2, handX + 6, handY);
    c.restore();
  }

  /** 左手前に投手の肩を配置。指先がリリース座標に重なってから球を離す。 */
  pitcher(ms: number, releaseX: number, releaseY: number, idle: number): void {
    const c = this.c;
    const load = ease((ms + WINDUP_MS) / 170);
    const release = ease((ms + 110) / 110);
    const follow = ease(ms / 225);
    const recover = ease((ms - 580) / 275);
    const shift = (-12 * load + 37 * release) * (1 - recover);
    const elbowX = 89 + shift * .62 + idle;
    const elbowY = 245 + idle - load * 85 + follow * 90 - recover * 5;
    const fx = mix(mix(mix(93, 76, load), releaseX, release), 65, follow) + recover * 28;
    const fy = mix(mix(mix(181, 119, load), releaseY, release), 319, follow) - recover * 138;
    c.save();
    c.lineCap = c.lineJoin = 'round';
    this.stroke(ink, 32, elbowX, elbowY, fx, fy);
    this.stroke(blue, 22, elbowX - 3, elbowY, fx - 2, fy);
    this.stroke(skin, 18, fx, fy + 6, fx, fy - 5);
    if (ms < 0) {
      this.oval(fx, fy, 11, 11, white);
      this.stroke('#c03e33', 1.5, fx - 6, fy - 8, fx - 2, fy, fx - 6, fy + 8);
      this.stroke(skin, 4, fx + 7, fy + 10, fx + 8, fy - 2);
    }
    c.translate(shift, idle + 13 * follow * (1 - recover));
    this.stroke('#acbdca', 45, 43, 212, elbowX - shift, elbowY - idle);
    this.stroke(white, 33, 43, 209, elbowX - shift - 2, elbowY - 6 - idle);
    this.stroke(navy, 4, elbowX - shift - 14, elbowY - 23, elbowX - shift - 21, elbowY + 10);
    this.oval(12, 160, 30, 40, skin);
    this.oval(4, 161, 29, 38, '#392a2b');
    this.oval(34, 163, 8, 10, '#c68658');
    this.oval(6, 137, 38, 27, this.gradient(110, 165, '#436694', navy, ink));
    this.stroke(navy, 7, -15, 151, 54, 141);
    this.stroke('#819cba', 1.8, 18, 115, 27, 124, 30, 140);
    this.poly(this.gradient(181, 351, white, '#e8eae7', '#9baec5'), -52, 215, 7, 181, 53, 194, 76, 242, 66, 325, 76, 365, -54, 365);
    this.stroke(navy, 4, -13, 184, 3, 192, 30, 188);
    this.stroke('#99aebc', 3, 55, 211, 61, 230, 59, 271);
    c.fillStyle = navy;
    c.font = '900 16px Arial';
    c.fillText('NISHI', 3, 234);
    c.font = '900 70px Arial';
    c.fillText('1', 3, 301);
    this.stroke('#7f97b4', 3, 46, 325, 24, 316, -4, 319);
    c.restore();
  }
}
