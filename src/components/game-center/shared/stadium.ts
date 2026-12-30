import { BASE_PATH } from './field-defense';
import { prepareAthleteSheets } from './diamond-art';
import { clamp } from './baseball-physics';
import type { Venue } from './game-settings';

type Context = CanvasRenderingContext2D;
type Angle = 'outfield' | 'backstop' | 'infield';
const backdrop = {
  outfield: ['night-outfield', 'ballpark-skyline'],
  backstop: ['night-backstop', 'pitch-backstop'],
  infield: ['night-infield', 'ballpark-skyline'],
} as const;

// A decoded WebP can still take a full frame to rasterize on its first
// draw. Keep the outfield ready for the camera cut, scoped to its image.
const panoramas = new WeakMap<HTMLImageElement, ImageBitmap>();
export function fieldPanorama(image: HTMLImageElement) {
  return panoramas.get(image) ?? image;
}

/** Share decoded sprites for one match, including its replay dialog. */
export class ParkCache {
  private readonly images = new Map<string, HTMLImageElement>();

  get(name:string) {
    const hit = this.images.get(name);
    if (hit) return hit;
    const image = new Image();
    image.decoding = 'async';
    image.src = 'assets/images/game/' + name + '.webp';
    this.images.set(name, image);
    const prepare = async () => {
      if (name.startsWith('diamond-')) return prepareAthleteSheets(image);
      if (backdrop.outfield.some(asset => asset === name) && typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(image).catch(() => null);
        if (bitmap) panoramas.set(image,bitmap);
      }
    };
    // Start decoding on request, including both uniforms requested while
    // picking the pitch. No frame waits for the background or sprite sheet.
    if (image.decode) void image.decode().then(prepare).catch(()=>{ /* offline fallback */ });
    else image.addEventListener('load',prepare,{once:true});
    return image;
  }

  /** Warm only the selected opening angle. A failed decode leaves the
   * normal canvas fallback in place without delaying the first pitch. */
  prepare(venue:Venue, batting:boolean) {
    const angle=batting ? 'outfield' : 'backstop';
    this.get(backdrop[angle][venue==='night'?0:1]);
    this.get('ballpark-clay');
    if(venue==='school')this.get('school-wings');
  }
}

const backgrounds = new Set<string>(['ballpark-clay', 'school-wings', ...Object.values(backdrop).flat()]);

export class ParkImages {
  private readonly watching = new Map<HTMLImageElement, () => void>();
  private frame = 0;
  private dirty = false;
  constructor(private readonly redraw: (background:boolean) => void,
    private readonly cache = new ParkCache()) {}

  view(venue: Venue, angle: Angle) {
    return this.image(backdrop[angle][venue === 'night' ? 0 : 1]);
  }

  image(name: string) {
    const image=this.cache.get(name);
    if (image.complete || this.watching.has(image)) return image;
    const loaded=()=>{
      this.watching.delete(image);
      this.dirty ||= backgrounds.has(name);
      if (this.frame) return;
      this.frame=requestAnimationFrame(()=>{
        this.frame=0;
        const background=this.dirty;
        this.dirty=false;
        this.redraw(background);
      });
    };
    this.watching.set(image,loaded);
    image.addEventListener('load',loaded,{once:true});
    return image;
  }

  destroy() {
    if(this.frame) cancelAnimationFrame(this.frame);
    this.watching.forEach((listener,image)=>image.removeEventListener('load',listener));
    this.watching.clear();
  }
}

export function wash(ctx: Context, start: number, end: number, ...stops: string[]) {
  const g = ctx.createLinearGradient(0, start, 0, end);
  stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color));
  return g;
}

export function standLayout(width:number,base:number,pan=0,behindFence=false,center=width/2) {
  // The stand stays full-height when a throw leaves only a strip of seats visible.
  const h = clamp(base+10,behindFence ? width*.33 : 0,width*.5);
  const shift = clamp(center-width/2,-width*.64,width*.64);
  const w = Math.max(width+20+2*Math.abs(shift),h*2.38);
  const spare = Math.max(0,w-width-18-2*Math.abs(shift));
  const x = (width-w)/2+shift-clamp(pan,-1,1)*spare/2;
  return {x,y:base-h,w,h};
}

/** Project the stadium in one panorama. Moving the view reveals sky above the light standards. */
export function stands(ctx: Context, image: HTMLImageElement | undefined, width: number,
  base: number, angle: Angle, pan = 0, behindFence = false,center?:number) {
  ctx.save();
  const {x,y,w,h}=standLayout(width,base,pan,behindFence,center);
  ctx.fillStyle = wash(ctx, -10, base, '#061842', '#144398', '#5277ab');
  ctx.fillRect(-10, -10, width + 20, base + 12);
  if (image?.naturalWidth) {
    const cut = behindFence ? .797 : angle === 'outfield' ? .967 : 1;
    ctx.drawImage(fieldPanorama(image), 0, 0, image.naturalWidth, image.naturalHeight * cut, x, y, w, h + 1);
    if (y > 0) {
      ctx.fillStyle = wash(ctx, -8, y + h * .13, '#041032', '#091f50', '#06154300');
      ctx.fillRect(-10, -10, width + 20, y + h * .13 + 11);
    }
    if (angle === 'outfield') {
      // Marquee is registered to the blank screen in night-outfield.webp.
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold ' + Math.round(h * .047) + 'px Arial';
      ctx.fillStyle = '#ffe1a3';
      ctx.fillText('HACHINOHE NISHI', x + w / 2, y + .546 / cut * h, w * .146);
    }
  } else {
    ctx.fillStyle = '#123246';
    ctx.fillRect(-10, base - h * .35, width + 20, h * .35 + 1);
    ctx.fillStyle = '#ecb459';
    ctx.fillRect(-10, base - h * .19, width + 20, 1.5);
  }
  ctx.restore();
}

type GroundLens = (x:number,z:number) => {x:number;y:number;scale:number};

/** Red clay and cut grass in real diamond coordinates. Project paths, not
 * screen-space line widths, so the base paths also work when seen edge-on. */
export function drawInfield(ctx:Context, project:GroundLens, grass:boolean) {
  const b = BASE_PATH / Math.SQRT2;
  const plate = project(0,0), second = project(0,2*b);
  const earth = wash(ctx,plate.y,second.y,'#985c40','#b37954','#9c6142');
  const patch = (x:number,z:number,r:number,fill:string | CanvasGradient) => {
    ctx.beginPath();
    for(let i=0;i<32;i++){
      const a=Math.PI*i/16;
      const p=project(x+Math.cos(a)*r,z+Math.sin(a)*r);
      ctx.lineTo(p.x,p.y);
    }
    ctx.closePath(); ctx.fillStyle=fill; ctx.fill();
  };
  if (grass) {
    ctx.beginPath();
    const vertex = (x:number,z:number) => {
      const p=project(x,z);ctx.lineTo(p.x,p.y);
    };
    vertex(-2,-.35); vertex(-b-2.1,b-.2); vertex(-b-2.4,b+2.25);
    // The clay follows each foul line before meeting the outfield grass.
    for(let i=-24;i<=24;i++){
      const a=i*.052;
      vertex(28.5*Math.sin(a),18.44+28.5*Math.cos(a));
    }
    vertex(b+2.4,b+2.25);vertex(b+2.1,b-.2);vertex(2,-.35);
    ctx.closePath();ctx.fillStyle=earth;ctx.fill();
    ctx.beginPath();
    vertex(0,2.3); vertex(-b+2.3,b);vertex(0,2*b-2.3);vertex(b-2.3,b);
    ctx.closePath();
    ctx.fillStyle=wash(ctx,plate.y,second.y,'#337247','#448441');ctx.fill();
    ctx.save();ctx.clip();
    for(let i=-2;i<=2;i++){
      ctx.beginPath();
      const z=i*9+18;
      vertex(-24,z-14);vertex(-24,z-9);vertex(24,z+19);vertex(24,z+14);
      ctx.closePath();ctx.fillStyle='#e3fa9618';ctx.fill();
    }
    ctx.restore();
    for(const [x,z] of [[b,b],[-b,b],[0,2*b]]) patch(x,z,3.45,earth);
    patch(0,0,4.05,earth);
  }
  patch(0,18.44,2.78,grass ? earth : '#a8896c');
  const mound=project(0,18.44);
  ctx.fillStyle='#fbf8e4';
  ctx.fillRect(mound.x-mound.scale*.305,mound.y-1,mound.scale*.61,Math.max(1,mound.scale*.12));
}

export function vignette(ctx: Context, w: number, h: number) {
  ctx.save();
  ctx.scale(w, h);
  const light = ctx.createRadialGradient(.5, .44, .19, .5, .44, .74);
  light.addColorStop(0, '#09122800');
  light.addColorStop(.6, '#06203413');
  light.addColorStop(1, '#03142789');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
}

let grass:HTMLCanvasElement|undefined;
/** A single, reusable buffer for the blades of grass. Stamping thousands
 * of translucent rectangles on a cold canvas can stall the first windup. */
export function turfGrain(c:Context,width:number,top:number,bottom:number,opacity=1) {
  if (!grass) {
    const tile=document.createElement('canvas');
    tile.width=640;
    tile.height=288;
    const surface=tile.getContext('2d')!;
    const ink=surface.createImageData(tile.width,tile.height);
    let seed=187;
    for (let i=0;i<ink.data.length;i+=4) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const value=seed>>>24;
      if (value>62) continue;
      const depth=i/ink.data.length;
      const bright=value<32;
      ink.data[i]=bright ? 241 : 13;
      ink.data[i+1]=bright ? 255 : 50;
      ink.data[i+2]=bright ? 180 : 30;
      ink.data[i+3]=(bright ? 37 : 45)*depth*(.5+(seed&255)/255);
    }
    surface.putImageData(ink,0,0);
    grass=tile;
  }
  c.save();
  c.globalAlpha*=opacity;
  c.drawImage(grass,0,top,width,bottom-top);
  c.restore();
}

/** Red clay with cool floodlit shadows. The original school soil supplies the grain. */
export function infieldClay(ctx: Context, clay: HTMLImageElement | undefined,
  width: number, top: number, bottom: number) {
  ctx.save();
  ctx.fillStyle = wash(ctx, top, bottom, '#ac7150', '#ab6241', '#74412e');
  ctx.fillRect(0, top, width, bottom - top);
  if (clay?.naturalWidth) {
    ctx.globalCompositeOperation = 'luminosity';
    ctx.globalAlpha = .69;
    ctx.drawImage(clay, 0, top, width, bottom - top);
  }
  ctx.restore();
}

/** High contrast on both the dark catcher and the brightly lit infield. */
export function strikeGrid(ctx: Context, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#1539572d';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#04183170'; ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, w, h);
  ctx.strokeStyle = '#ffffffbf'; ctx.lineWidth = 1.25;
  ctx.strokeRect(0, 0, w, h);
  ctx.beginPath();
  for (const f of [1/3, 2/3]) {
    ctx.moveTo(0, f * h); ctx.lineTo(w, f * h);
    ctx.moveTo(f * w, 0); ctx.lineTo(f * w, h);
  }
  ctx.strokeStyle = '#ffffff69'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath();
  for (const i of [0, 1]) for (const j of [0, 1]) {
    ctx.moveTo((i ? .88 : .12) * w, j * h);
    ctx.lineTo(i * w, j * h);
    ctx.lineTo(i * w, (j ? .88 : .12) * h);
  }
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

export function stitchedBall(ctx: Context, x: number, y: number, r: number, spin: number,
  colors: readonly string[], keyX: number, dim = false) {
  ctx.save();
  const grad = ctx.createRadialGradient(x + keyX * r * .34, y - r * .37, 0, x, y, r);
  const stops = [0, .32, .63, .85, 1];
  colors.forEach((color, i) => grad.addColorStop(stops[i], color));
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill(); ctx.lineWidth = dim ? 1.3 : .6;
  ctx.strokeStyle = dim ? '#172c43cb' : '#0d142e62'; ctx.stroke();
  if (r > 4) {
    ctx.translate(x, y);
    ctx.rotate(spin); ctx.scale(r, r);
    for (const sign of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(sign * .6, -.77);
      ctx.bezierCurveTo(sign * .20, -.38, sign * .20, .38, sign * .60, .77);
      ctx.lineWidth = .094; ctx.strokeStyle = '#9b302b'; ctx.stroke();
      if (r >= 7) {
        ctx.strokeStyle = '#b8433a'; ctx.lineWidth = .058; ctx.beginPath();
        for (let k = -4; k <= 4; k++) {
          const v = k * .155, u = sign * (.3 + .47 * v * v);
          ctx.moveTo(u - .11, v - .04); ctx.lineTo(u + .11, v + .04);
        }
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
