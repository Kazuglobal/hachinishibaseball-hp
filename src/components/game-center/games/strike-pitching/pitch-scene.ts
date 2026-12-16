import { clamp } from '../../shared/baseball-physics';
import { SWING_MS, WINDUP_MS } from './pitch-model';

type Surface = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
const TAU = Math.PI * 2;
const white = '#fffdf0', navy = '#122740';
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

  private shape(paint: Paint, path: (p: Surface) => void): void {
    const c = this.c;
    c.beginPath(); path(c); c.closePath(); c.fillStyle = paint; c.fill();
  }

  private ribbon(
    a: [number, number, number], b: [number, number, number], d: [number, number, number],
    palette: [string, string, string],
  ): void {
    // 背景側の腕や脚をハイライト、布地、陰の三面で立体的に見せる。
    const dx = d[0] - a[0], dy = d[1] - a[1], length = Math.hypot(dx, dy) || 1;
    const ux = dy / length, uy = -dx / length;
    const g = this.c.createLinearGradient(b[0] - ux * b[2], b[1] - uy * b[2],
      b[0] + ux * b[2], b[1] + uy * b[2]);
    const [lit, mid, shade] = ux > 0 ? palette : [palette[2], palette[1], palette[0]];
    g.addColorStop(0, lit); g.addColorStop(.44, mid); g.addColorStop(1, shade);
    this.shape(g, c => {
      c.moveTo(a[0]-ux*a[2],a[1]-uy*a[2]);
      c.quadraticCurveTo(b[0]-ux*b[2],b[1]-uy*b[2],d[0]-ux*d[2],d[1]-uy*d[2]);
      c.quadraticCurveTo(d[0]+dx/length*d[2]*.45,d[1]+dy/length*d[2]*.45,d[0]+ux*d[2],d[1]+uy*d[2]);
      c.quadraticCurveTo(b[0]+ux*b[2],b[1]+uy*b[2],a[0]+ux*a[2],a[1]+uy*a[2]);
    });
  }

  private cap(x: number, y: number, brim: number, helmet = false): void {
    const c = this.c;
    c.save(); c.translate(x,y); c.scale(brim,1);
    const g = this.gradient(-16, 10, helmet ? '#b96a4d' : '#698598',
      helmet ? '#7b332c' : '#293f53', helmet ? '#371e26' : '#121b29');
    this.shape(g, p=>{
      p.moveTo(-13,-3); p.bezierCurveTo(-17,-21, 4,-23, 12,-12);
      p.quadraticCurveTo(18,-6,14,6); p.quadraticCurveTo(-1,-4,-13,-3);
    });
    this.stroke(helmet ? '#d99468' : '#95a8b7', .6,-11,-10,-7,-15,0,-17,6,-15);
    this.shape(helmet ? '#55272a' : '#182939',p=>{
      p.moveTo(-13,-3); p.bezierCurveTo(-28,1,-28,7,-16,6);
      p.lineTo(7,-1); p.quadraticCurveTo(-4,-6,-13,-3);
    });
    if (helmet) {
      this.oval(7,5,6,8,'#5b292c',.25);
      this.oval(7,4,2.3,3.2,'#2c2528');
    }
    c.restore();
  }

  private cleat(x: number,y: number, direction: number, angle = 0, scale = 1): void {
    const c = this.c;
    c.save(); c.translate(x,y); c.scale(direction*scale, scale); c.rotate(angle);
    this.oval(3,0,15,2.2,'rgba(52,31,25,.38)');
    this.shape(this.gradient(-10,3,'#4e5b6b','#1a2735','#0a1421'),p=>{
      p.moveTo(-7,-10); p.lineTo(2,-11); p.quadraticCurveTo(6,-5,14,-4);
      p.quadraticCurveTo(17,-3,16,0); p.quadraticCurveTo(5,3,-9,0); p.lineTo(-9,-7);
    });
    this.stroke('#9b9d9a',1.1,-8,0,3,1,15,-.4);
    for (const k of [-6,0,6,12]) this.oval(k,1.4,.8,1.3,'#322c25');
    this.stroke('#b3b0a6',.8,1,-6,6,-5,4,-6.8,9,-4.7);
    c.restore();
  }

  private mask(x: number, y: number, catcher: boolean, look = 0): void {
    const c = this.c;
    c.save(); c.translate(x,y);
    c.scale(catcher ? 1 : .92, catcher ? 1 : .92);
    this.oval(0,0,13.8,18.4,this.gradient(-18,18,'#6b7e94',catcher ? '#283e57' : '#2b333d','#111927'));
    this.shape('#0e1820',p=>{
      p.moveTo(-11,-7); p.quadraticCurveTo(0,-12,11,-7);
      p.lineTo(10,8); p.quadraticCurveTo(0,15,-10,8);
    });
    this.oval(look*.45,-1,8.3,8.1,this.gradient(-9,9,'#efbd93','#be845f','#704736'));
    this.stroke('#3e2929',1.4,look-7,-4,look-3,-4);
    this.stroke('#3e2929',1.4,look+3,-4,look+7,-5);
    this.oval(look-.3,.1,1.9,2.2,'#e4ac7a');
    this.stroke('#393439',1.7,-10,-9,-12,-3,-8,10,0,13,8,10,12,-3,10,-9);
    this.stroke('#aab7b6',.9,-10,-9,-12,-3,-8,10,0,13,8,10,12,-3,10,-9);
    for (const i of [-7,0,6]) {
      this.stroke('#30383c',2.6,-10,i-1,0,i+1,10,i-1);
      this.stroke('#c5d1cb',.8,-10,i-1.6,0,i+.3,10,i-1.6);
    }
    this.stroke('#a4b6c6',1,-10,-12,-6,-15,3,-16);
    c.restore();
  }

  /** 捕球時は肩を引き、ミットを閉じる。球審はレシーバーの肩越しに見る。 */
  battery(x: number,y: number,recoil: number,idle: number,close: number,called: boolean): void {
    const c=this.c;
    const lean=clamp((x-240)*.22,-13,13), squat = idle + recoil * .45;
    const call = called ? ease((close-.38)/.38) : 0;
    c.save(); c.lineCap=c.lineJoin='round';
    this.oval(233,269,52,6,'rgba(45,27,21,.32)');
    this.ribbon([219,184,16],[195,198,16],[186,254,7],['#586375','#343e4f','#202937']);
    this.ribbon([240,182,17],[267,200,15],[275,254,7],['#556269','#323c4e','#1b2634']);
    this.cleat(186,258,-1,0,.74); this.cleat(275,257,1,0,.74);
    this.shape(this.gradient(121,193,'#627b87','#354b59','#202d3a'),p=>{
      p.moveTo(209,107+call*-8); p.quadraticCurveTo(223,96,241,109); p.lineTo(265,118);
      p.quadraticCurveTo(269,141,256,150); p.lineTo(249,185);
      p.quadraticCurveTo(226,197,207,186); p.lineTo(202,148); p.quadraticCurveTo(191,134,193,121);
    });
    this.stroke('#2a3a48',1.2,200,129,207,146,206,160);
    this.stroke('#bbc7c9',.7,199,121,203,120,213,117);
    const ux=mix(185,183,call),uy=mix(176,112,call);
    this.ribbon([197,129,9],[188,149,8],[ux,uy,4],['#677f89','#414f61','#263443']);
    this.oval(ux,uy,4.3,5.3,this.gradient(uy-5,uy+5,'#d9a583','#a97158','#664834'));
    if (call > .2) this.stroke('#795342',.8,ux-2,uy-4,ux+2,uy-3,ux+3,uy);
    this.mask(216+idle*.25,99-call*11,false,(x-240)*.009);
    const legs: [number,number,number][]=[[-1,194,197],[1,287,282]];
    for (const [s,k,f] of legs) {
      this.ribbon([240+s*17+lean,212+squat,14],[k-s*6,186,15],[k,200,11],['#e4d9c4','#9eabb7','#5d6570']);
      this.shape(this.gradient(191,256,'#607b91','#314a63','#101c2e'),p=>{
        p.moveTo(k-10,197); p.quadraticCurveTo(k-3,183,k+11,197);
        p.lineTo(f+6,255); p.quadraticCurveTo(f+2,261,f-8,254);
      });
      this.stroke('#93a1a9',1.25,k-6,200,(k+f)/2-7,229,f-4,251);
      this.stroke('#111e2d',2,k+9,207,k+12,208,k-7,213);
      this.stroke('#172637',2,f+7,244,f-7,247);
      this.cleat(f,267,s,0,.72);
    }
    c.save(); c.translate(240+lean,squat);
    this.ribbon([-21,151,12],[-37,177,12],[-42,203,7],['#b9c2c5','#66788b','#243346']);
    this.ribbon([-42,203,7],[-23,208,8],[-14,212,4],['#657983','#32485f','#1e2f41']);
    this.shape(this.gradient(144,226,'#e4ddc9','#9bacbe','#424f5e'),p=>{
      p.moveTo(-11,141);p.lineTo(11,141);p.quadraticCurveTo(31,143,37,157);p.lineTo(31,187);
      p.lineTo(25,213);p.quadraticCurveTo(3,221,-24,217);p.lineTo(-31,180);p.lineTo(-37,154);
      p.quadraticCurveTo(-28,147,-11,141);
    });
    this.shape(this.gradient(145,225,'#68819b','#29374d','#1d2c3d'),p=>{
      p.moveTo(-25,145);p.lineTo(-12,148);p.lineTo(0,161);p.lineTo(12,148);p.lineTo(24,145);
      p.quadraticCurveTo(29,166,26,195);p.quadraticCurveTo(25,204,1,223);
      p.quadraticCurveTo(-19,219,-25,204);p.quadraticCurveTo(-26,177,-25,145);
    });
    for(let j=0;j<5;j++){
      const yy=162+10*j, width=21-Math.max(0,j-2)*2;
      this.stroke('#152835',2.8,-width,yy+1,0,yy+5,width,yy+1);
      this.stroke('#7089a0',.8,-width,yy-1,0,yy+3,width,yy-1);
    }
    this.mask(0,135,true,(x-240)*.025); c.restore();
    const gx=x+recoil*.3, gy=y+recoil;
    this.ribbon([267+lean,154+squat,10],[279+lean+(gx-240)*.27,190+squat,10],[gx,gy+9,5],['#8398a5','#446077','#182c43']);
    c.translate(gx,gy);
    c.rotate((gx-243)/120-.27+close*.40);
    c.scale(1-close*.25,1-close*.30);
    const leather = this.gradient(-18,18,'#cc965c','#a36c42','#5f3d2c','#382a26');
    this.shape(leather,p=>{
      p.moveTo(-9,16);p.bezierCurveTo(-22,9,-20,-10,-12,-16);
      p.quadraticCurveTo(-7,-21,-3,-15);p.quadraticCurveTo(5,-24,13,-13);
      p.bezierCurveTo(21,-7,16,11,6,18);p.quadraticCurveTo(-3,21,-9,16);
    });
    this.oval(1,-1,10,11,this.gradient(-10,10,'#513a2a','#704329','#362a24'),.32);
    this.oval(-12,2,4,11,this.gradient(-9,13,'#db9e60','#8d5430','#554036'),-.40);
    for(let k=0;k<11;k++){
      const t=-2.72+k*.48;
      const mx=Math.cos(t)*14,my=Math.sin(t)*17;
      this.stroke('#e2b884',.95,mx,my,mx*.83,my*.86);
    }
    this.stroke('#b68961',.8,-4,-13,-2,-10,1,-14,5,-12,8,-15);
    c.restore();
  }

  /** バットの芯が接触時刻で投球地点を通る。踏み込みと腰の回転は手に先行。 */
  batter(t: number,tx: number,ty: number,swing: boolean,missed: boolean,idle: number): void {
    const c=this.c;
    const gather = ease((t+390)/184), stride=ease((t+220)/110);
    const rotate=swing?ease((t+SWING_MS+30)/145):0;
    const drive=swing?ease((t+SWING_MS)/SWING_MS):0;
    const finish=swing?ease(t/210):0, reset=ease((t-500)/310);
    const action=1-reset, weight=(rotate+.7*stride-.45*gather)*action;
    const cx=326-10*weight, hip=170-1.8*stride+idle*.5;
    const xF=304-13*stride*action,yF=271-7*(Math.sin(stride*Math.PI))*action;
    const xB=351+3*finish*action,yB=277-3*rotate*action;
    c.save();c.lineCap=c.lineJoin='round';
    for(const side of [1,-1]) {
      const front=side<0;const fx=front?xF:xB, fy=front?yF:yB;
      const kx=mix(cx+side*17,fx,.44)-4*weight, ky=212+side*1.2+idle*.5;
      const hx=cx+side*9;
      this.ribbon([hx,hip,12],[kx,ky-3,11],[kx+side,ky+20,8],
        front?['#f2e7d5','#c4c5c3','#737681']:['#cfceca','#a9afb6','#616c7b']);
      this.stroke('#8d4540',1.1,hx+7,hip+5,kx+8,ky-2,kx+7,ky+13);
      this.stroke('#7c8187',.7,kx-8,ky+6,kx-3,ky+10,kx+2,ky+8);
      this.ribbon([kx+side,ky+13,7],[mix(kx,fx,.60),ky+28,7],[fx,fy-7,4],
        ['#53657b','#293a53','#0b1829']);
      this.stroke('#713432',1.6,kx+side+2,ky+17,mix(kx,fx,.63)+2,ky+28,fx+2,fy-9);
      this.cleat(fx,fy,front?-1:1,front?0:rotate*action*.25,.92);
    }
    const should=-10*weight;
    const torsoTop = hip-55.5;
    c.save();c.translate(cx,hip);c.rotate(-.12-rotate*action*.23);
    this.shape(this.gradient(-63,3,'#fff1d9','#cad2d1','#9cabb7','#6b7785'),p=>{
      p.moveTo(-17,-62);p.quadraticCurveTo(-5,-67,8,-65);p.quadraticCurveTo(23,-62,26,-51);
      p.quadraticCurveTo(20,-28,17,-19);p.quadraticCurveTo(12,-10,17,-2);
      p.quadraticCurveTo(1,5,-18,0);p.quadraticCurveTo(-18,-12,-21,-24);p.quadraticCurveTo(-24,-49,-17,-62);
    });
    this.stroke('#8b4442',1.4,-7,-63,-2,-56,-5,-35,-4,-8);
    this.stroke('#777d84',.95,22,-48,14,-38,12,-29);
    this.stroke('#8d8c86',.9,-16,-28,-9,-24,-5,-21);
    this.stroke('#ece8d6',1.0,6,-20,13,-17,15,-13);
    this.stroke('#30383e',4.4,-17,-.5,-6,1,16,-.5);
    this.stroke('#bc9f76',1.3,-9,.2,-4,1);
    this.ribbon([-3,-61,6],[-7,-65,6],[-8,-72,5],['#d0a488','#916149','#573f33']);
    c.translate(-8,-81+idle*.25);c.rotate(-rotate*action*.12);
    this.shape(this.gradient(-13,14,'#f0bc8d','#c69267','#8a5949'),p=>{
      p.moveTo(-13,-8);p.lineTo(-14,-2);p.lineTo(-17,4);p.lineTo(-13,5);
      p.quadraticCurveTo(-13,13,-7,15);p.quadraticCurveTo(2,16,9,4);p.lineTo(11,-8);
    });
    this.stroke('#43352e',1.15,-13,-2,-9,-2);
    this.oval(-11,-.3,.8,.55,'#2f2d31');
    this.stroke('#6b4637',.75,-12,8,-8.5,8.2);
    this.cap(0,-8,1,true);c.restore();

    const bx=mix(mix(342+gather*2,295,drive),317,finish);
    const by=mix(mix(110+idle-gather*5,143+(ty-180)*.48,drive),111,finish);
    const tx1=mix(mix(376,tx+(tx-bx)*.25,drive),362,finish);
    const ty1=mix(mix(39,ty+(ty-by)*.25-(missed?23:0),drive),52,finish)
      -38*Math.sin(drive*Math.PI)+45*Math.sin(finish*Math.PI);
    this.ribbon([cx-13,torsoTop+should*.15,9],[cx-26-9*rotate,torsoTop+33,10],[bx-3,by+4,4],
      ['#aa6153','#733c37','#43282d']);
    const wood=this.gradient(Math.min(by,ty1),Math.max(by,ty1)+1,'#e4c499','#b08d61','#614834');
    this.ribbon([bx-2,by+3,2.8],[mix(bx,tx1,.53),mix(by,ty1,.53),4.2],[tx1,ty1,4.4],['#dac09d','#a18059','#725438']);
    this.stroke(wood,1,mix(bx,tx1,.46)-1,mix(by,ty1,.46),tx1-1,ty1);
    this.stroke('#383333',2,bx+2,by-1,mix(bx,tx1,.22),mix(by,ty1,.22));
    this.ribbon([cx+15,torsoTop+3,8],[cx+27-18*rotate,torsoTop+31,9],[bx+2,by+4,5],
      ['#d9986d','#9b6b52','#573934']);
    this.ribbon([cx+14,torsoTop-4,11],[cx+21-8*rotate,torsoTop+10,11],[cx+22-11*rotate,torsoTop+20,8],
      ['#f5e9d6','#c7c9c6','#838c9d']);
    this.stroke('#744744',1.7,cx+17-11*rotate,torsoTop+18,cx+22-11*rotate,torsoTop+20,cx+28-11*rotate,torsoTop+18);
    this.oval(bx,by,5.6,5.3,this.gradient(by-5,by+5,'#f4e5c9','#b5b8b8','#697686'),-.28);
    this.oval(bx+4,by-6.3,4.9,4.2,this.gradient(by-11,by-1,'#f4e5c9','#b5b8b8','#697686'),-.28);
    this.stroke('#763f37',1,bx-3,by+3,bx+4,by+2,bx+4,by-1);
    c.restore();
  }

  /** オーバースロー。軸足から踏み出し脚へ体重を移し、手首を返して球を離す。 */
  pitcher(ms: number,releaseX: number,releaseY: number,idle: number): void {
    const c=this.c;
    const gather=ease((ms+WINDUP_MS)/165), step=ease((ms+180)/133);
    const rotation=ease((ms+120)/120), follow=ease(ms/235), recovery=ease((ms-510)/360);
    const action=1-recovery;
    const shift=(-11*gather+25*step+21*rotation)*action;
    const headX=23+shift+18*follow*action,headY=144-8*gather+29*follow*action+idle;
    const shoulderX=50+shift+14*follow*action, shoulderY=198-10*gather+26*follow*action;
    const elbowX=mix(75,45,gather)+shift+21*rotation*action,
          elbowY=226-72*gather+24*rotation+58*follow*action;
    const hx=mix(mix(92,64,gather),releaseX,rotation)+40*follow*action;
    const hy=mix(mix(173,130,gather),releaseY,rotation)+136*follow*action+idle*(1-rotation);
    c.save(); c.lineCap=c.lineJoin='round';
    // 手前の足は画角外。踏み込み足はリリース前に地面へ着く。
    if(step>.16 && action>.15){
      const footX=mix(65,119,step),footY=355-27*Math.sin(step*Math.PI);
      this.oval(footX,355,32,5,'rgba(33,31,26,.22)');
      this.ribbon([33+shift,314,25],[52+shift,345-11*step,19],[footX-18,footY-12,11],['#efebe4','#b7c3c6','#6b8798']);
      this.ribbon([footX-22,footY-15,11],[footX-6,footY-16,10],[footX-2,footY-6,8],['#eceadd','#aebdc2','#626f7d']);
      this.stroke('#9ca8a8',.9,footX-29,footY-18,footX-12,footY-13,footX-10,footY-7);
      this.cleat(footX,footY,1,-.32*(1-step),1.2);
    }
    // 右上腕と前腕の直線的なつなぎ目をなくし、肘からリリースへ連動させる。
    this.ribbon([shoulderX,shoulderY,19],[elbowX-8,elbowY-4,16],[elbowX,elbowY,12],
      ['#e9e7d8','#a4b3bb','#55697a']);
    this.ribbon([elbowX,elbowY,11],[mix(elbowX,hx,.52),mix(elbowY,hy,.52),11],[hx,hy+11,6],
      ['#d5a483','#a36a4c','#647080']);
    this.stroke('#dfb98c',.8,mix(elbowX,hx,.65)-3,mix(elbowY,hy,.65)+3,hx-4,hy+12);
    this.oval(hx,hy+6,8,10,this.gradient(hy-5,hy+18,'#f3c59b','#be8567','#85553e'),-.25);
    if(ms<0) {
      const ball=this.c.createRadialGradient(hx-3,hy-5,1,hx,hy,10);
      ball.addColorStop(0,'#fff9e7');ball.addColorStop(.65,'#ded8c3');ball.addColorStop(1,'#aaaba2');
      this.oval(hx,hy,10,10,ball);
      this.stroke('#9c4f40',.85,hx-6,hy-7,hx-3,hy-2,hx-3,hy+2,hx-5,hy+6);
      for(let i=0;i<6;i++)this.stroke('#af5748',.8,hx-5.5+(i>2?0:.8),hy-5+i*2,hx-3,hy-5.5+i*2);
    }
    // 球をまたぐ人差し指と中指、支える親指。リリース後は手のひらが伏せる。
    const curl=1-rotation*.62+follow*.56;
    this.stroke('#8e5e4b',3,hx+5,hy+12,hx+10,hy+6,hx+8,hy+1);
    this.stroke('#dfaf89',2,hx+4,hy+11,hx+9,hy+6,hx+8,hy+1);
    this.stroke('#d8a47a',3.1,hx+8,hy+4,hx+7,hy-5*curl,hx+3,hy-8*curl);
    this.stroke('#ebbd93',2.1,hx+5,hy+3,hx+3,hy-6*curl,hx+1,hy-9*curl);
    this.stroke('#7e5c46',.8,hx+3,hy-4*curl,hx+6,hy-4.5*curl);
    this.stroke('#f1ceae',.8,hx+1.4,hy-7*curl,hx+4,hy-7.8*curl);
    c.translate(shift,idle + 13*follow*action);
    c.rotate(.13*rotation*action);
    const cloth=c.createLinearGradient(-10,207,80,288);
    cloth.addColorStop(0,'#f1ead5');cloth.addColorStop(.46,'#d0d7d5');cloth.addColorStop(.72,'#a1afb5');cloth.addColorStop(1,'#758896');
    this.shape(cloth,p=>{
      p.moveTo(-34,206);p.quadraticCurveTo(-18,185,5,179);
      p.bezierCurveTo(20,182,33,180,53,186);p.quadraticCurveTo(68,194,71,213);
      p.quadraticCurveTo(66,239,64,255);p.quadraticCurveTo(57,288,69,315);p.lineTo(62,365);p.lineTo(-47,367);
    });
    this.stroke('#26384a',3.3,-4,181,12,187,32,183);
    this.stroke('#c1c5be',.95,-3,184,12,190,34,185);
    this.stroke('#85959c',1.15,42,188,59,202,55,228,59,247);
    this.stroke('#e2e4dc',1.1,44,191,55,203,52,223,56,245);
    this.stroke('#889aa3',1.4,65,275,51,285,55,304,65,328);
    this.stroke('#a9b6b7',1,57,270,47,277,42,276);
    this.stroke('#8396a2',1.5,25,312,44,315,56,326);
    this.stroke('#9eada8',1.2,-5,330,9,325,17,327);
    this.stroke('#b8c1bd',1,37,348,48,351,54,357);
    c.save();c.translate(9,250);c.transform(.93,.09,-.05,1,0,0);
    c.fillStyle='#304457';c.font='850 14px Arial';c.fillText('NISHI',0,-14);
    c.font='900 57px Arial';c.fillText('1',5,41);c.restore();
    c.restore();
    c.save();c.translate(headX,headY);c.rotate(.08+follow*.25*action);
    this.shape(this.gradient(-15,47,'#dba77c','#bd8c6a','#795242'),p=>{
      p.moveTo(-20,-15);p.quadraticCurveTo(1,-24,17,-10);p.lineTo(27,7);
      p.quadraticCurveTo(26,16,21,18);p.lineTo(21,31);p.quadraticCurveTo(13,33,12,44);
      p.quadraticCurveTo(2,47,-7,39);p.lineTo(-15,25);p.quadraticCurveTo(-28,7,-20,-15);
    });
    this.shape(this.gradient(-19,26,'#574032','#3d2b27','#2c2224'),p=>{
      p.moveTo(-20,-13);p.quadraticCurveTo(1,-25,18,-12);p.lineTo(22,2);
      p.quadraticCurveTo(10,8,11,22);p.quadraticCurveTo(-3,36,-14,21);p.quadraticCurveTo(-24,7,-20,-13);
    });
    this.oval(19,12,5.2,8.3,this.gradient(4,20,'#cf9a72','#bf8361','#815b49'),.15);
    this.stroke('#925e46',.9,18,8,21,7,22,11,18,14,18,16);
    c.translate(-4,-10);c.scale(1.62,1.6);this.cap(0,0,-1);
    c.restore();
  }
}
