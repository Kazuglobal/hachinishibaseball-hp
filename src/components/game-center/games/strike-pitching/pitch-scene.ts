import { infieldClay, stands, turfGrain, wash } from '../../shared/stadium';
import type { Venue } from '../../shared/game-settings';
import { PITCHER_CAMERA_FIT } from './pitch-model';
import { handSign, type Hand } from '../../shared/handedness';
import type { UniformId } from '../../shared/uniform-preference';
import { BALLPARK_LIGHT } from '../../shared/ballpark-light.generated';
import { awayBatterPose } from '../../shared/player-motion';
import { referenceRearPitcherPose } from './reference-pitch-motion';
import { paintBatter, paintPitcher } from '../../shared/player-art';
import { clamp } from '../../shared/baseball-physics';

type Surface = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
const TAU = Math.PI * 2;
const light = BALLPARK_LIGHT.pitching;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (t: number) => (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;

/** Track the actual pitch through the plate. On contact the catcher
 * relaxes the receiving arm during the follow-through, in either view. */
export function mittFollow(progress: number, sinceHitMs?: number): number {
  const track = ease((progress - .52) / .48);
  return sinceHitMs === undefined ? track : track * (1 - ease(sinceHitMs / 240));
}

/** 放送カメラの絵作り。描画座標は 480×360 を基準に拡縮。 */
export class PitchScene {
  constructor(private c: Surface, private uniform: UniformId = 'classic', private crew?: HTMLImageElement) {}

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

  /** Reverse camera, not a mirrored view of the outfield. The wall, clay,
   * chalk powder and lighting are composited once on the DPR-sized cache. */
  stadium(backstop?: HTMLImageElement, venue: Venue = 'school', clay?: HTMLImageElement): void {
    const c = this.c;
    let seed = 107;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    c.save();
    if (venue === 'night') {
      stands(c, backstop, 480, 209, 'backstop');
      c.fillStyle = wash(c, 209, 360, '#335d32', '#54934c', '#397740');
      c.fillRect(0, 209, 480, 151);
      // The plate and the near mound have separate dirt cutouts in the turf.
      c.save();
      c.beginPath();
      c.ellipse(240, 265, 389, 34, 0, 0, TAU);
      // The planted lead toe is at y=315 in either handedness.
      c.ellipse(240, 377, 405, 70, 0, 0, TAU);
      c.clip();
      infieldClay(c,clay,480,226,360);
      c.fillStyle=this.gradient(307,360,'#35190852','#fcce9614','#4a211d1d');
      c.fillRect(0,307,480,53);
      c.restore();
      turfGrain(c,480,210,360,.63);
      c.textAlign = 'center';
      c.font = 'italic 900 13px Arial';
      c.fillStyle = '#d7e7dc99';
      c.fillText('HACHINOHE', 62, 178);
      c.fillText('NISHI', 422, 178);
      c.fillStyle = '#071b2f19'; c.fillRect(0,0,480,209);
    } else if (backstop?.naturalWidth) {
      // Build from skyline + lower clay separately: no photographed plate
      // appears between the player and the actual projected plate.
      const nw=backstop.naturalWidth, nh=backstop.naturalHeight;
      c.drawImage(backstop,0,0,nw,nh*.53,0,0,480,188);
      c.drawImage(backstop,0,nh*.58,nw,nh*.42,0,188,480,173);
      const air = this.gradient(47, 188, light.sky + '09', '#162c4027', '#15263110');
      c.fillStyle = air; c.fillRect(0, 47, 480, 141);
      const ground = this.gradient(188, 360, ...light.clay);
      c.globalAlpha = .15; c.fillStyle = ground; c.fillRect(0, 188, 480, 172);
      c.globalAlpha = 1;
    } else {
      // Synchronous fallback. Missing artwork must not block the first pitch.
      c.fillStyle = this.gradient(0, 144, light.sky, light.rim, light.shade);
      c.fillRect(0, 0, 480, 145);
      for (let x = 0; x <= 480; x += 7) this.stroke('#182c3938', .6, x, 42, x, 145);
      for (let y = 42; y < 145; y += 7) this.stroke('#182c3938', .6, 0, y, 480, y);
      for (let x = 0; x <= 480; x += 120) this.stroke('#3b4847', 2.5, x, 42, x, 145);
      c.fillStyle = this.gradient(143, 215, '#405348', '#253c39', '#20312f');
      c.fillRect(0, 143, 480, 72);
      c.fillStyle = this.gradient(215, 221, ...light.turf); c.fillRect(0, 215, 480, 6);
      c.fillStyle = this.gradient(221, 360, ...light.clay); c.fillRect(0, 221, 480, 139);
      for (let i=0; i<3000; ++i) {
        c.fillStyle = rand() > .5 ? '#fff8ce24' : '#261e1833';
        c.fillRect(rand()*480, 221 + rand()*139, .6+rand()*2, .3+rand());
      }
    }

    c.font = 'italic 900 11px Arial'; c.textAlign = 'center';
    c.fillStyle = light.rim + '87';
    if (venue === 'school' && !backstop) c.fillText('HACHINOHE NISHI', 122, 174);

    // Uneven clay under the cleats and soft grains of chalk along the lines.
    for (const side of [-1, 1]) {
      c.save(); c.translate(240, 276); c.scale(side, 1);
      for (const track of [59, 125]) {
        const patch = c.createRadialGradient(track, 1, 0, track, 1, 29);
        patch.addColorStop(0, '#4625156c'); patch.addColorStop(1, '#57372900');
        this.oval(track, 1, 29, 8, patch);
        for (let i=0; i<76; ++i) {
          const x = track + (rand()+rand()-1)*28, y = 1 + (rand()-.5)*10;
          this.oval(x, y, .4+rand()*3, .18+rand()*.45, rand()>.5?'#37291e5b':'#ffd89b52', -.09+rand()*.2);
        }
      }
      const chalk = (x1:number, y1:number, x2:number, y2:number) => {
        this.stroke('#fff6dec2', 1.5, x1,y1,x2,y2);
        const count=Math.ceil(Math.hypot(x2-x1,y2-y1)*2);
        for(let i=0; i<count; i++) {
          const t=rand();
          c.fillStyle=rand()>.25?'#fff6db75':'#63372167';
          c.fillRect(mix(x1,x2,t)+rand()*2.5-1.25, mix(y1,y2,t)+rand()*2.5-1.25,.3+rand(),.2+rand()*.6);
        }
      };
      chalk(42,-10,180,-10); chalk(180,-10,193,12); chalk(193,12,45,12);
      chalk(45,12,42,-10); chalk(193,12,245,18);
      c.restore();
    }
    // 本塁は投手側が平ら。先端は捕手側。
    this.poly('#77513c', 213, 280, 267, 280, 266, 275, 240, 271, 214, 275);
    this.poly(this.gradient(270,279,light.cloth[2],light.cloth[0],light.rim),
      214,278,266,278,266,274,240,270,214,274);
    for (let i=0; i<55; ++i) {
      c.fillStyle=light.bounce+'6a'; c.fillRect(215+rand()*49,274+rand()*3,.3+rand()*1.6,.6);
    }
    const shade = c.createRadialGradient(245, 195, 80, 245, 195, 300);
    shade.addColorStop(0, '#0a182800'); shade.addColorStop(1, '#0a18284a');
    c.fillStyle = shade; c.fillRect(0,0,480,360);
    c.restore();
  }

  private batteryShadow(lean: number): void {
    const c=this.c;
    c.save();
    c.translate(234 - light.keyX*23 + lean*.28, 269);
    c.rotate(-light.keyX*.095); c.scale(75,10);
    const penumbra = c.createRadialGradient(0,0,.12,0,0,1);
    penumbra.addColorStop(0,'#241c1a9c'); penumbra.addColorStop(1,'#221d1b00');
    c.fillStyle=penumbra; c.fillRect(-1,-1,2,2);
    c.restore();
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
    const [lit, mid, shade] = ux*light.keyX < 0 ? palette : [palette[2], palette[1], palette[0]];
    g.addColorStop(0, lit); g.addColorStop(.44, mid); g.addColorStop(1, shade);
    this.shape(g, c => {
      c.moveTo(a[0]-ux*a[2],a[1]-uy*a[2]);
      c.quadraticCurveTo(b[0]-ux*b[2],b[1]-uy*b[2],d[0]-ux*d[2],d[1]-uy*d[2]);
      c.quadraticCurveTo(d[0]+dx/length*d[2]*.45,d[1]+dy/length*d[2]*.45,d[0]+ux*d[2],d[1]+uy*d[2]);
      c.quadraticCurveTo(b[0]+ux*b[2],b[1]+uy*b[2],a[0]+ux*a[2],a[1]+uy*a[2]);
    });
  }

  private cleat(x: number,y: number, direction: number, angle = 0, scale = 1): void {
    const c = this.c;
    c.save(); c.translate(x,y); c.scale(direction*scale, scale); c.rotate(angle);
    c.save();
    c.translate(3, 1.5); c.scale(22,4.5);
    const contact=c.createRadialGradient(0,0,0,0,0,1);
    contact.addColorStop(0, '#271a12c4'); contact.addColorStop(1, '#291c1300');
    c.fillStyle=contact; c.fillRect(-1,-1,2,2); c.restore();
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
    for(const side of [-1,1]){
      this.oval(4.4*side,-2.1,2.1,.83,'#fff0d9');
      this.oval(4.4*side+look*.52,-2,.91,1.03,'#2b2023');
      this.stroke('#2c2323',.62,2.4*side,-2,5.2*side,-3,7*side,-2.7);
    }
    this.oval(look*.5,.5,1.75,2.5,'#e4ac7a');
    this.stroke('#7a4032',.74,-1+look*.5,2,look*.5,2.55,1.3+look*.5,2);
    this.stroke('#693932',.92,-2.6,4.6,1.7,4.4);
    this.stroke('#111a28',1.9,-9,-9,-6,9,-3,13);
    this.stroke('#111a28',1.9,9,-9,6,9,3,13);
    this.stroke('#b2bec1',.65,-9,-9,-6,9,-3,13);
    this.stroke('#b2bec1',.65,9,-9,6,9,3,13);
    this.stroke('#393439',1.7,-10,-9,-12,-3,-8,10,0,13,8,10,12,-3,10,-9);
    this.stroke('#aab7b6',.9,-10,-9,-12,-3,-8,10,0,13,8,10,12,-3,10,-9);
    for (const i of [-7,0,6]) {
      this.stroke('#30383c',2.6,-10,i-1,0,i+1,10,i-1);
      this.stroke('#c5d1cb',.8,-10,i-1.6,0,i+.3,10,i-1.6);
    }
    this.stroke(light.rim,1,10,-12,6,-15,-3,-16);
    c.restore();
  }

  /** Draw while the transparent atlas decodes, or on older devices. */
  private vectorCrew(x:number,lean:number,squat:number,call:number,idle:number,recoil:number) {
    const c=this.c;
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
    // The plate umpire bends the elbow to call the strike, rather than
    // collapsing the whole arm into a single curved ribbon.
    const ux=mix(183,174,call),uy=mix(175,109,call);
    const ex=179-12*call, ey=150-10*call;
    this.ribbon([198,127,9],[188-9*call,134,9],[ex,ey,6.1],['#667782','#414f61','#263443']);
    this.oval(ex,ey,6.2,6.5,'#414f61');
    this.oval(ex,ey,6.1,6.3,'#364757');
    this.ribbon([ex,ey,5.8],[ex-2,(ey+uy)/2,6.5],[ux,uy,4],['#d4a77f','#a76d4e','#754a3f']);
    this.stroke('#172a40',1.7,ex-4,ey-6,ex+5,ey-1,ex+8,ey);
    this.stroke('#b8c5c4',.6,ex-4,ey-8,ex+4,ey-4,ex+8,ey-2);
    this.oval(ux,uy,5.3,6.3,this.gradient(uy-6,uy+6,'#e3b489','#ad7251','#664834'));
    for(let i=-2;i<4;i+=2) this.stroke('#673524',.59,ux+i,uy-3,ux+i-1,uy+1);
    this.stroke('#e1ab7b',1.86,ux-3,uy+2,ux+1,uy,ux+3,uy-3);
    this.stroke('#bbc9c5',1.11,206,120,218,125,233,118);
    this.stroke('#203143',2,203,120,217,128,235,120,234,132);
    this.stroke('#243449',.8,217,127,218,143);
    this.stroke('#1a2b39',1.1,195,139,202,136,207,136);
    this.poly('#1c3244',196,126,205,125,206,132,201,135,196,132);
    this.stroke('#bfa565',.85,198,128,204,128,201,132,198,128);
    this.mask(216+idle*.25,99-call*11,false,(x-240)*.009);
    // The catcher sits into his knees; continuous hip-to-knee folds keep
    // the jersey, leg guards and shoes connected throughout mitt recoil.
    const hips=240+lean;
    this.oval(hips,212+squat,32,14,this.gradient(198,226,light.cloth[3],'#343843'));
    const legs: [number,number,number][]=[[-1,194,197],[1,287,282]];
    for (const [s,k,f] of legs) {
      const h=hips+s*13, gy=212+squat;
      this.shape(this.gradient(182,gy+13,light.cloth[1],light.cloth[2],light.cloth[4],'#46404a'),p=>{
        p.moveTo(h,gy-13); p.quadraticCurveTo(k-s*5,171,k+s*8,189);
        p.quadraticCurveTo(k+s*16,199,k+s*4,208);
        p.quadraticCurveTo(k-s*9,216,h+s*10,gy+11); p.lineTo(h-s*8,gy+8);
      });
      this.stroke('#39425658',1.35,k-s*11,195,k-s*16,197,h+s*7,gy-5);
      this.stroke(light.rim+'9a',1.1,k-s*12,192,k-s*17,196,h+s*5,gy-7);
      this.shape(this.gradient(191,256,'#607b91','#314a63','#101c2e'),p=>{
        p.moveTo(k-10,197); p.quadraticCurveTo(k-3,183,k+11,197);
        p.lineTo(f+6,255); p.quadraticCurveTo(f+2,261,f-8,254);
      });
      this.oval(k,199,10.2,12.1,this.gradient(187,211,'#afbfca','#496881','#162c43'));
      this.oval(k,198,7.8,8.3,this.gradient(189,205,'#7d96a8','#324458'));
      this.stroke('#93a1a9',1.25,k-6,200,(k+f)/2-7,229,f-4,251);
      this.stroke('#162234',1.6,k+3,212,(k+f)/2+4,229,f+3,246);
      this.stroke('#8a98a7',.65,k-5,214,k+4,216,k+6,214);
      this.stroke('#e5c48a',1.3,k-7,199,k,202,k+6,199);
      this.stroke('#142335',8,f,253,f,263);
      this.stroke('#647689',.85,f-5,251,f+4,251);
      this.stroke('#111e2d',2,k+9,207,k+12,208,k-7,213);
      this.stroke('#172637',2,f+7,244,f-7,247);
      this.cleat(f,267,s,0,.72);
    }
    c.save(); c.translate(240+lean,squat);
    this.ribbon([-21,151,12],[-37,177,12],[-42,203,7],['#b9c2c5','#66788b','#243346']);
    this.oval(-42,203,7.4,7.5,'#344355');
    this.ribbon([-42,203,7],[-23,208,8],[-14,212,4],['#657983','#32485f','#1e2f41']);
    this.shape(this.gradient(144,226,light.cloth[1],light.cloth[3],light.cloth[4]),p=>{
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
    this.stroke('#0d2137',1.35,-24,152,-24,197,-17,209);
    this.stroke('#0d2137',1.35,24,152,24,197,17,209);
    this.stroke('#a4b8c7',.8,-24,149,-14,151,-4,158);
    this.stroke(light.rim,.9,24,149,14,151,4,158);
    this.stroke('#ddb874',1.3,-4,161,0,163,4,161);
    this.mask(lean*.19,135+recoil*.13,true,(x-240)*.025); c.restore();
  }

  /** 捕球時は肩を引き、ミットを閉じる。球審はレシーバーの肩越しに見る。 */
  battery(x: number,y: number,recoil: number,idle: number,close: number,callProgress: number): void {
    const c=this.c;
    const lean=clamp((x-240)*.22,-13,13), squat = idle + recoil * .45;
    const call = ease(callProgress);
    c.save(); c.lineCap=c.lineJoin='round';
    this.batteryShadow(lean);
    const art = this.crew?.naturalWidth===2400 ? this.crew : undefined;
    if (art) {
      // Layer origins are fixed to the feet. The glove and elbow are driven
      // continuously by the same target the pitch is travelling towards.
      for(const side of [-1,1]){
        this.oval(233+53*side,257,17,2.6,'#1c161763');
        this.oval(240+45*side,267,18,2.7,'#150d1594');
      }
      const pose=Math.round(clamp(lean/5.5,-2,2))+2;
      const signal=Math.round(call*4);
      c.drawImage(art,480*signal,0,480,624,160,56,160,208);
      c.drawImage(art,432*pose,624,432,492,168,108+squat*.34,144,164);
    } else {
      this.vectorCrew(x,lean,squat,call,idle,recoil);
    }
    const gx=x+recoil*.3, gy=y+recoil;
    // Shoulder, elbow and mitt remain visibly linked, even at outside corners.
    const elbowX=273+lean+(gx-240)*.21, elbowY=183+squat+(gy-175)*.55;
    this.ribbon([266+lean,155+squat,9],[276+lean,163+squat,10],[elbowX,elbowY,6.7],
      ['#eff0da','#a8b6bf','#60778c']);
    this.oval(elbowX,elbowY,7.2,7.2,'#293d54');
    this.ribbon([elbowX,elbowY,7.2],[(elbowX+gx)/2,(elbowY+gy)/2+8,7.3],[gx,gy+8,5],
      ['#627c95','#334a65','#122640']);
    this.stroke('#a0b1b7',.8,elbowX+2,elbowY+3,(elbowX+gx)/2,(elbowY+gy)/2+7);
    c.translate(gx,gy);
    c.rotate((gx-243)/120-.27+close*.40);
    if (art) {
      const squeeze=Math.round(ease(close)*4);
      c.drawImage(art,144*squeeze,1116,144,144,-24,-24,48,48);
      c.restore();
      return;
    }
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
    this.stroke(light.bounce,.8,-4,-13,-2,-10,1,-14,5,-12,8,-15);
    c.restore();
  }

  /** バットの芯が接触時刻で投球地点を通る。 */
  batter(t:number,tx:number,ty:number,swing:boolean,missed:boolean,idle:number,hand:Hand,centerX:number,jersey=8,reducedMotion=false):void {
    const c = this.c, left = hand === 'left';
    // Transform the hitter and inverse-transform the contact point, not the field or the zone.
    const p = awayBatterPose(t,left ? 2 * centerX - tx : tx,ty,swing,missed,idle);
    c.save();
    if (left) { c.translate(2 * centerX,0); c.scale(handSign(hand),1); }
    paintBatter(c,p,true,this.uniform,left,jersey,reducedMotion);
    c.restore();
  }

  /** Coordinates in the pitcher's local rig. The rubber remains fixed as
   * the pivot foot lifts. Mirror the cleat marks together with the stance. */
  private mound():void {
    const c=this.c;
    c.save();
    this.oval(58,493,91,11,'#49281535');
    this.poly('#603c27',-11,495,125,495,126,501,-12,501);
    this.poly(this.gradient(489,498,'#c2ab8a','#e3d7bb','#c6b196'),
      -10,490,124,490,125,497,-11,497);
    this.stroke('#e9ddc6ad',1.3,-10,490,124,490);
    this.oval(56,490,43,4,'#7d4a2d99',-.032);
    this.oval(150,446,43,6,'#5426124d',.025);
    this.stroke('#562d1666',2.4,126,443,155,447,186,445);
    this.stroke('#dfac8099',1.4,117,448,153,450,193,447);
    // A few isolated clumps of clay help ground the shoe during the kick.
    for(const [x,y] of [[5,493],[32,496],[79,494],[104,490],[118,441],[113,448],[149,452],[177,443],[186,448]]) {
      this.oval(x,y,3.6,1.3,'#663b25bc',.13);
      this.oval(x+1,y-.7,2.7,.8,'#cf9971be',.13);
    }
    c.restore();
  }

  pitcher(ms:number,releaseX:number,releaseY:number,idle:number,hand:Hand,centerX:number):void {
    // Reflect the rig but pin its hand to the projected ball on release under either hand.
    const c=this.c, fit=PITCHER_CAMERA_FIT, left=hand === 'left';
    const rigX = left ? 2 * centerX - releaseX : releaseX;
    c.save();
    if (left) { c.translate(2 * centerX,0); c.scale(handSign(hand),1); }
    c.translate(rigX*(1-fit),releaseY*(1-fit));
    c.scale(fit,fit);
    this.mound();
    paintPitcher(c,referenceRearPitcherPose(ms,rigX,releaseY,idle),ms<0,true,this.uniform,left);
    c.restore();
  }
}
