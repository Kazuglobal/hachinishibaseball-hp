import { drawInfield, stands, vignette } from '../../shared/stadium';
import type { Venue } from '../../shared/game-settings';
import { clamp, fenceDistanceAt, FIELD } from '../../shared/baseball-physics';
import type { UniformId } from '../../shared/uniform-preference';
import { CATCH } from './catch-dynamics';
import { BALLPARK_LIGHT } from '../../shared/ballpark-light.generated';

const light = BALLPARK_LIGHT.fielding;
export const SKYLINE = 'assets/images/game/ballpark-skyline.webp';

type Pen = CanvasRenderingContext2D;
type Ink = string | CanvasGradient;
type Project = (x: number, y: number, z: number) => { x: number; y: number; scale: number } | null;

function oval(c: Pen, color: Ink, x: number, y: number, rx: number, ry: number) {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  c.fillStyle = color; c.fill();
}

function stroke(c: Pen, color: Ink, width: number, ...xy: number[]) {
  c.beginPath(); c.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
  c.lineWidth = width; c.strokeStyle = color; c.stroke();
}

function polygon(c: Pen, color: Ink, ...xy: number[]) {
  c.beginPath(); c.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
  c.closePath(); c.fillStyle = color; c.fill();
}

function ramp(c: Pen, top: number, bottom: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

/** Build a single 128 m x 16 m translucent dry-clay grain strip. The low
 * frequency patches and compacted dirt are deterministic, never game RNG. */
let soil: HTMLCanvasElement | undefined;
function soilStrip() {
  if (soil) return soil;
  const tile = document.createElement('canvas');
  tile.width = 1536; tile.height = 192;
  const p = tile.getContext('2d')!;
  const texture = p.createImageData(tile.width, tile.height);
  let seed = 1711;
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const tufts = new Float32Array(192 * 24);
  for (let i = 0; i < tufts.length; i++) tufts[i] = rand() - .5;
  for (let i = 0; i < tile.width * tile.height; i++) {
    const x = i % tile.width, y = Math.floor(i / tile.width);
    const patch = tufts[Math.floor(y / 8) * 192 + Math.floor(x / 8)];
    const tone = .8 * (rand() - .5) + .45 * (rand() - .5) + .24 * patch;
    texture.data[i * 4] = tone > 0 ? 252 : 27;
    texture.data[i * 4 + 1] = tone > 0 ? 242 : 34;
    texture.data[i * 4 + 2] = tone > 0 ? 216 : 30;
    texture.data[i * 4 + 3] = Math.abs(tone) * 83;
  }
  p.putImageData(texture, 0, 0);
  return soil = tile;
}

/** Short world-aligned strips approximate perspective. Keep the soil
 * texture locked to the ground when the camera tracks a catch. */
function soilDetail(c: Pen, w: number, h: number, camX: number, camZ: number, project: Project) {
  const tile = soilStrip();
  const centre = tile.width * .5 + 12 * camX;
  for (let z = Math.max(44, Math.floor(camZ - 36)); z < camZ - 1.7; z += .5) {
    const a = project(0, 0, z), b = project(0, 0, z + .5);
    if (!a || !b || a.y > h + 8) break;
    const span = (w + 16) * 24 / (a.scale + b.scale);
    c.globalAlpha = clamp((z - camZ + 36) / 14, 0, 1);
    c.drawImage(tile, centre - span * .5, (z % 16) * 12, span, 6,
      -8, a.y, w + 16, b.y - a.y + .3);
  }
  c.globalAlpha = 1;
}

/** Only use the distant fence and skyline, never a second photographed
 * mound or bases. Camera tilt can reveal more sky without moving the field. */
export function paintPark(c: Pen, w: number, h: number, camX: number,
  camZ: number, project: Project, atlas?: HTMLImageElement, skyline?: HTMLImageElement, uniform: UniformId = 'classic', venue: Venue = 'school') {
  const plate = project(0, 0, 0)!;
  const base = plate.y;
  c.save();
  c.fillStyle = ramp(c, 0, base, '#819fc7', light.sky, '#eedfc3', '#5e6a51');
  c.fillRect(-8, -8, w + 16, base + 10);
  const night = venue === 'night';
  if (night) {
    stands(c,skyline,w,base,'infield',camX/70);
  } else if (skyline?.naturalWidth) {
    const fit = Math.max((w + 16) * 1.14 / skyline.naturalWidth, (base + 8) / skyline.naturalHeight);
    const sw = (w + 16) / fit, sh = (base + 8) / fit;
    const crop = (skyline.naturalWidth - sw) * .5;
    c.drawImage(skyline, crop + clamp(camX * .0016 * sw, -crop, crop),
      skyline.naturalHeight - sh, sw, sh, -8, -8, w + 16, base + 9);
  }
  c.fillStyle = night ? ramp(c,base,h, '#628d46','#4d8e40','#458346','#2e6338') : ramp(c, base, h, ...light.clay);
  c.fillRect(-8, base, w + 16, h - base + 10);
  if (night) {
    // The grass stripes stay anchored while the camera tracks left and right.
    const near = Math.max(0, camZ-1.25);
    for (const sign of [1, -1]) {
      for (let n=-224; n<224; n+=16) {
        const a=project(n,0,0)!, b=project(n+8,0,0)!;
        const d=project(n+sign*near,0,near)!, e=project(n+8+sign*near,0,near)!;
        if (Math.max(b.x,e.x)<-8 || Math.min(a.x,d.x)>w+8) continue;
        polygon(c, sign>0 ? '#d3d9751c' : '#123a3220',a.x,a.y,b.x,b.y,e.x,e.y,d.x,d.y);
      }
    }
    drawInfield(c,(x,z) => project(x,0,z)!,true);
  }
  soilDetail(c, w, h, camX, camZ, project);
  const sideLight = c.createLinearGradient(0, base, w, h);
  sideLight.addColorStop(0, '#fff5d323'); sideLight.addColorStop(.5, '#fff2d408');
  sideLight.addColorStop(1, '#23323828');
  c.fillStyle = sideLight; c.fillRect(-8, base, w + 16, h - base + 10);
  const step = FIELD.BASE_PATH / Math.sqrt(2);
  const bases = [[0, 0], [step, step], [0, 2 * step], [-step, step]].map(([x,z]) => project(x, 0, z)!);
  const mound = project(0, 0, FIELD.MOUND_TO_PLATE)!;
  if (!night) oval(c, light.clay[1], mound.x, mound.y, 3 * mound.scale, Math.max(1, .51 * mound.scale));
  for (const side of [-1, 1]) {
    const end = Math.min(camZ - 1.3, fenceDistanceAt(45,venue) / Math.sqrt(2));
    const to = project(side * end, 0, end)!;
    stroke(c, '#fff4dece', Math.max(1.2, w * .002), plate.x, plate.y, to.x, to.y);
  }
  bases.forEach(p => { c.fillStyle = '#fffaec'; c.fillRect(p.x - p.scale * .25, p.y - 1, Math.max(3, p.scale * .5), 2.3); });
  // A few infielders supply scale without competing with the controllable centre fielder.
  for (const [x, z] of [[-24,25], [-11,36], [11,36], [24,25], [0,18], [0,0]]) {
    const p = project(x, 0, z)!;
    if (p.x < 0 || p.x > w) continue;
    const s = p.scale;
    if (atlas?.complete && atlas.naturalWidth === SHEET_WIDTH) {
      const height = Math.max(6, s * 1.88);
      oval(c, '#23312750', p.x + height * .24, p.y + height * .049, height * .4, height * .086);
      drawPose(c, atlas, x === 0 ? 8 : 3, p.x, p.y, height);
      continue;
    }
    stroke(c, '#203945', .55 * s, p.x, p.y, p.x, p.y - 1.65 * s);
    stroke(c, '#f2ead1', .51 * s, p.x, p.y - .26 * s, p.x, p.y - 1.28 * s);
    oval(c, uniform === 'gray-red' ? '#9f1734' : '#172e46', p.x, p.y - 1.58 * s, .26 * s, .21 * s);
  }
  // Distant limits of the outfield. Every strip uses the same curved fence as the simulation.
  c.beginPath();
  for (let a = -45; a < 45; a++) {
    const p = (angle: number, margin: number) => {
      const t = angle * Math.PI / 180, d = fenceDistanceAt(angle,venue) - margin;
      return project(d * Math.sin(t), 0, d * Math.cos(t));
    };
    const a1 = p(a, 0), a2 = p(a + 1, 0), b1 = p(a, 5), b2 = p(a + 1, 5);
    if (a1 && a2 && b1 && b2) {
      c.moveTo(a1.x, a1.y); c.lineTo(a2.x, a2.y); c.lineTo(b2.x, b2.y); c.lineTo(b1.x, b1.y); c.closePath();
    }
  }
  c.fillStyle = night ? '#a16643' : light.clay[2]; c.fill();
  if (night) vignette(c,w,h);
  c.restore();
}

/** Articulated player in a 100-unit frame. Run cycle follows distance, not refresh rate. */
export function paintPlayer(c: Pen, x: number, y: number, height: number, speed: number,
  metres: number, heading: number, jump: number, dive: number, reach: number, lean: number,
  uniform: UniformId = 'classic') {
  const red = uniform === 'gray-red';
  const striped = uniform === 'classic-pinstripe';
  const trim = red ? '#9f1734' : '#203852';
  const pace = Math.sin(metres * 2.55) * speed;
  const flight = dive < 0 ? 0 : clamp(Math.min(dive / .34, (1 - dive) / .28), 0, 1);
  const bend = (1 - reach) * .05 + .04 * Math.abs(pace);
  const s = height / 100;
  c.save();
  oval(c, '#1c302964', x - light.keyX * height * .21, y + s * 4.8, height * (.36 + flight * .22), s * 5.8);
  oval(c, '#07251f42', x, y + s * .7, s * 14, s * 2.6);
  c.translate(x, y - jump * height / 1.82);
  c.scale(s, s); c.rotate(heading * (1.35 * flight + .1 * speed));
  c.scale(1, 1 - bend);
  c.lineCap = c.lineJoin = 'round';
  for (const side of [-1, 1]) {
    const ankle = side * (14 + Math.abs(pace) * 7) - 10 * pace + jump * side * 6;
    const toe = -3 - Math.max(0, side * pace * 26) - jump * 11;
    const knee = side * (14 - 5 * pace);
    stroke(c, red ? trim : '#182f48', 9, knee, -27, ankle, toe);
    stroke(c, red ? '#cf4c59' : '#355875', 3, knee - 2, -22, ankle - 2, toe);
    stroke(c, '#9ba6b0', 14, side * 6, -49, knee, -26);
    stroke(c, red ? '#c8cad0' : '#fff8e6', 10, side * 6 - 1, -49, knee - 1, -27);
    if (striped) {
      for (const d of [-4, -1, 2]) stroke(c, '#152a4870', .62, side * 6 + d, -49, knee + d, -27);
    }
    stroke(c, '#697580', 1.5, side * 6 + side * 5, -49, knee + side * 5, -27);
    stroke(c, '#12243b', 6, ankle, toe, ankle + side * 6, toe);
    stroke(c, '#dbc9a7', 1.4, ankle, toe + 3, ankle + side * 6, toe + 3);
  }
  const fabric = c.createLinearGradient(-16, -73, 17, -58);
  const cloth = red ? ['#e1e2e6', '#c8cad0', '#9faab5', '#8e98a4'] : light.cloth;
  fabric.addColorStop(0, cloth[2]); fabric.addColorStop(.38, cloth[0]);
  fabric.addColorStop(.72, cloth[1]); fabric.addColorStop(1, cloth[3]);
  polygon(c, fabric, -10, -50, -16, -75, -6, -81, 6, -81, 16, -75, 10, -50, 11, -44, -11, -44);
  if (striped) {
    for (let d = -12; d <= 12; d += 3) stroke(c, '#152a4870', .62, d, -76, d * .77, -50);
  }
  stroke(c, '#122b46', 3, -11, -49, 11, -49);
  stroke(c, '#9eabb1', 1, -8, -52, 6, -55);
  c.fillStyle = red ? trim : '#153354'; c.font = '900 21px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('8', 0, -56);
  const raised = Math.max(reach, jump, flight);
  const elbow = -57 - raised * 32 + pace * 3;
  const glove = -49 - 62 * raised + 5 * pace;
  const gx = -23 - 9 * (1 - raised) + lean * 12;
  stroke(c, '#ac6137', 7.5, -13, -73, -23, elbow, gx, glove);
  stroke(c, trim, 8.2, -13, -73, -23, elbow);
  stroke(c, fabric, 11, -12, -74, -17, -70 - 10 * raised);
  stroke(c, trim, 8, 13, -73, 23, -60 + 7 * pace);
  stroke(c, '#dc945c', 7, 23, -60 + 7 * pace, 20 + 6 * pace, -46 - 14 * raised);
  stroke(c, fabric, 11, 12, -74, 17, -69);
  oval(c, '#512919', gx, glove, 10, 10);
  oval(c, '#bb6b35', gx, glove, 8.5, 9);
  for (let i = -1; i <= 1; i++) stroke(c, '#6b381b', 1.8, gx + 3 * i, glove, gx + 5 * i, glove - 7);
  stroke(c, '#edbb7e', 2, gx - 5, glove + 5, gx + 5, glove + 5);
  oval(c, '#d88a52', 0, -85, 9, 9);
  oval(c, '#242027', 0, -88, 8.2, 7.5);
  oval(c, red ? trim : '#142945', 0, -93, 10.5, 7.8);
  oval(c, red ? '#cf4c59' : '#335776', -2, -96, 6.8, 3);
  stroke(c, uniform === 'classic' ? '#ffc96c' : '#172339', 1.6, -9, -91, 9, -91);
  c.restore();
}

// Load only one pre-lit atlas for the whole team. All kits use identical
// frame origins and timing, including the high-resolution ready pose.
export const FIELDER_ATLAS: Record<UniformId, string> = {
  classic: 'assets/images/game/catch-fielder.webp',
  'gray-red': 'assets/images/game/catch-fielder-gray-red.webp',
  'classic-pinstripe': 'assets/images/game/catch-fielder-classic-pinstripe.webp',
};

interface FielderPose {
  x: number;
  y: number;
  height: number;
  vx: number;
  vz: number;
  distance: number;
  jumpHeight: number;
  jumpPhase: number;
  divePhase: number;
  diveLeft: boolean;
  reach: number;
  ready: boolean;
  flightTime: number;
  /** Post-play clock; remains null while the ball is live. */
  elapsed: number | null;
  caught: boolean;
}

export const SHEET_WIDTH = 2256;
const RUN = 16, JUMP = 144, SECURE = 160, DIVE = 168;
const STRIDE = 3.5; // metres per full gait cycle, calibrated to RUN_FOOT in Blender

/** Undo pack-catch-fielder.py's transparent crop. Both tile sizes share
 * the projected ground plane of the original square render. */
function drawPose(c: Pen, atlas: HTMLImageElement | HTMLCanvasElement, frame: number, x: number, y: number, height: number, ready = false) {
  const d = atlas.width / SHEET_WIDTH;
  if (ready) {
    const size = height * 1.86;
    c.drawImage(atlas, 1680 * d, 0, 576 * d, 576 * d, x - size * .5, y - size * .7635, size, size);
    return;
  }
  const unit = height * 1.86 / 224;
  if (frame >= DIVE) {
    const i = frame - DIVE;
    c.drawImage(atlas, (1680 + i % 3 * 192) * d, (576 + Math.floor(i / 3) * 138) * d, 192 * d, 138 * d,
      x - 96 * unit, y - 121 * unit, 192 * unit, 138 * unit);
  } else {
    c.drawImage(atlas, frame % 14 * 120 * d, Math.floor(frame / 14) * 176 * d, 120 * d, 176 * d,
      x - 60 * unit, y - 155 * unit, 120 * unit, 176 * unit);
  }
}

/** Reuse the actual 200 silhouettes, not a fixed oval. A quarter-size
 * matte gives soft projection edges without a per-frame filter or readback. */
const mattes = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function shadowSheet(atlas: HTMLImageElement) {
  const cached = mattes.get(atlas);
  if (cached) return cached;
  const matte = document.createElement('canvas');
  matte.width = atlas.naturalWidth / 4;
  matte.height = atlas.naturalHeight / 4;
  const pen = matte.getContext('2d')!;
  pen.drawImage(atlas, 0, 0, matte.width, matte.height);
  pen.globalCompositeOperation = 'source-in';
  pen.fillStyle = '#122523'; pen.fillRect(0, 0, matte.width, matte.height);
  mattes.set(atlas, matte);
  return matte;
}

/** Advance presentation through the landing even after the physics and
 * controls have stopped. A miss must not leave the fielder floating. */
export function paintFielderSprite(c: Pen, atlas: HTMLImageElement, pose: FielderPose) {
  const { x, y, height, vx, vz, distance, jumpPhase, divePhase, diveLeft,
    reach, ready, flightTime, caught, elapsed } = pose;
  const after = elapsed ?? 0;
  const dive = divePhase >= 0 ? divePhase + after / CATCH.diveTime : -1;
  const jump = jumpPhase >= 0 ? jumpPhase + after / CATCH.jumpTime : -1;
  const lift = jump < 0 || jump >= 1 ? 0 : elapsed === null ? pose.jumpHeight : 3 * jump * (1 - jump);

  let frame: number;
  if (dive >= 0 && (dive < 1 || caught)) {
    // A successful dive ends on one knee; on a miss gather both feet.
    const fraction = Math.min(caught ? .86 : 1, dive);
    frame = DIVE + (diveLeft ? 16 : 0) + Math.round(15 * fraction);
  } else if (jump >= 0 && jump < 1) {
    frame = JUMP + Math.round(15 * Math.min(caught ? .78 : 1, jump));
  } else if (caught) {
    const pull = jumpPhase < 0 ? after : after - (1 - jumpPhase) * CATCH.jumpTime;
    frame = SECURE + Math.round(7 * clamp(pull / .44, 0, 1));
  } else if (elapsed !== null) {
    frame = Math.round(7 * clamp(after / .45, 0, 1));
  } else if (Math.hypot(vx, vz) >= 1.2) {
    const octant = (8 + Math.round(Math.atan2(vx, -vz) * 4 / Math.PI)) % 8;
    frame = RUN + octant * 16 + Math.floor(distance * 16 / STRIDE) % 16;
  } else if (flightTime < CATCH.reveal) {
    frame = Math.round(7 * flightTime / CATCH.reveal);
  } else {
    frame = 8 + Math.round(reach * 7);
  }

  const sprawl = dive < 0 ? 0 : clamp(Math.min(dive / .4, (1 - dive) / .29), 0, 1);
  const spread = height * (.26 + .32 * sprawl);
  const rise = lift * height / 1.82;
  c.save();
  c.translate(x, y);
  c.transform(1, 0, light.keyX * .64, -.21, 0, 0);
  c.globalAlpha = .37 - .15 * lift;
  const matte = shadowSheet(atlas);
  drawPose(c, matte, frame, 0, -rise, height, ready);
  // Soft penumbra broadens as the player's feet leave the grass.
  c.globalAlpha = .10;
  drawPose(c, matte, frame, height * (.014 + lift * .033), -rise - height * .021, height, ready);
  c.restore();
  c.save();
  c.globalAlpha = 1 - lift * 1.1;
  oval(c, '#142f252e', x, y + 1, spread, height * .056);
  oval(c, '#13211f4a', x, y, spread * .78, height * .028);
  c.restore();
  drawPose(c, atlas, frame, x, y - rise, height, ready);
}
