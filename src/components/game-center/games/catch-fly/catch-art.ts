import { clamp, fenceDistanceAt, FIELD } from '../../shared/baseball-physics';
import { CATCH } from './catch-dynamics';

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

/** Grandstand, hills and tower lights use a distant parallax layer; the diamond is in metres. */
export function paintPark(c: Pen, w: number, h: number, camX: number,
  camZ: number, project: Project, atlas?: HTMLImageElement) {
  const plate = project(0, 0, 0)!;
  const base = plate.y;
  const unit = Math.min(h, w * .82);
  const pan = -camX * .0025;
  c.save();
  c.fillStyle = ramp(c, 0, base, '#3172ac', '#89c7e4', '#ffdf9d', '#ffa76a');
  c.fillRect(-8, -8, w + 16, base + 10);
  const sunX = w * (.75 + pan * .4), sunY = base - unit * .16;
  const halo = c.createRadialGradient(sunX, sunY, 1, sunX, sunY, unit * .48);
  halo.addColorStop(0, '#fffbd6'); halo.addColorStop(.24, '#ffce8088'); halo.addColorStop(1, '#ffb56000');
  c.fillStyle = halo; c.fillRect(0, 0, w, base);
  oval(c, '#fffee1', sunX, sunY, unit * .032, unit * .032);
  for (let i = 0; i < 7; i++) {
    const x = w * (.05 + .17 * i + pan * .65), y = base - unit * (.22 + .08 * Math.sin(i * 2));
    oval(c, '#fff4e250', x, y, unit * .1, unit * .009);
    oval(c, '#ffeed847', x - unit * .05, y - unit * .013, unit * .054, unit * .011);
  }
  for (let j = 0; j < 2; j++) {
    c.beginPath(); c.moveTo(-10, base + 1);
    for (let i = -2; i <= 78; i++) {
      const n = i * .31 + j * 3 + pan;
      c.lineTo(i * w / 76, base - unit * (.108 - j * .03 +
        .026 * Math.sin(n) + .009 * Math.cos(3.1 * n) + .005 * Math.sin(7 * n)));
    }
    c.lineTo(w + 10, base + 1); c.fillStyle = j ? '#446275' : '#728397'; c.fill();
  }

  // Tiered bleachers and backstop. Crowd colours are fixed, not random per frame.
  const deck = base - unit * .071;
  c.fillStyle = '#455863'; c.fillRect(-8, deck, w + 16, base - deck + 1);
  for (let row = 0; row < 5; row++) {
    const y = deck + unit * (.005 + row * .009);
    c.fillStyle = '#273e52'; c.fillRect(-8, y, w + 16, unit * .004);
    for (let i = -12; i < 112; i++) {
      const v = (i + 13) * 29 + row * 13;
      if (!(v % 5) || !(i % 16)) continue;
      c.fillStyle = ['#858e92', '#dabda0', '#ecaa60', '#edf2e2', '#b37e6d', '#6396af'][v % 6];
      c.fillRect((i / 99 + pan) * w, y - unit * .003, unit * .004, unit * .006);
    }
  }
  const lip = base - unit * .019;
  c.fillStyle = '#174840'; c.fillRect(-8, lip, w + 16, base - lip + 1);
  c.fillStyle = '#ffcd78'; c.fillRect(-8, lip, w + 16, 1.2);
  for (const side of [-1, 1]) {
    const x = w * (.5 + side * .34 + pan), top = deck - unit * .135;
    stroke(c, '#40515c', unit * .009, x, deck, x, top);
    stroke(c, '#c4bbb0', unit * .002, x - 1, deck, x - 1, top);
    c.fillStyle = '#364857'; c.fillRect(x - .046 * unit, top - .02 * unit, .092 * unit, .04 * unit);
    for (let i = -3; i <= 3; i++) for (let row = -1; row <= 1; row++) {
      oval(c, '#fff6c8', x + .012 * unit * i, top + .011 * unit * row, unit * .004, unit * .004);
    }
    const roofX = w * (.5 + pan) + side * .158 * unit;
    stroke(c, '#162e40', unit * .01, roofX, deck, roofX, deck - unit * .042);
  }
  const middle = w * (.5 + pan);
  polygon(c, '#17344b', middle - .23 * unit, deck - .045 * unit, middle + .23 * unit,
    deck - .045 * unit, middle + .19 * unit, deck - .026 * unit, middle - .19 * unit, deck - .026 * unit);
  stroke(c, '#ffd180', 1.4, middle - .23 * unit, deck - .045 * unit, middle + .23 * unit, deck - .045 * unit);

  c.fillStyle = ramp(c, base, h, '#90b65a', '#4b9759', '#317c52', '#185845');
  c.fillRect(-8, base, w + 16, h - base + 10);
  // World-locked mowing bands taper towards the infield.
  c.fillStyle = '#e7ff9a17';
  for (let z = 0; z < camZ - 1.2; z += 8) {
    const a = project(0, 0, z)!;
    const b = project(0, 0, z + 4);
    c.fillRect(-8, a.y, w + 16, (b?.y ?? h + 8) - a.y);
  }
  const edge = project(0, 0, 44)!;
  c.fillStyle = ramp(c, base, edge.y, '#d6a574', '#c98152');
  c.beginPath(); c.moveTo(plate.x, base);
  for (let a = -55; a <= 55; a += 4) {
    const r = a * Math.PI / 180, p = project(Math.sin(r) * 44, 0, Math.cos(r) * 44)!;
    c.lineTo(p.x, p.y);
  }
  c.closePath(); c.fill();
  const step = FIELD.BASE_PATH / Math.sqrt(2);
  const bases = [[0, 0], [step, step], [0, 2 * step], [-step, step]].map(([x,z]) => project(x, 0, z)!);
  const inner = [[0, 4], [step - 4, step], [0, 2 * step - 4], [4 - step, step]].map(([x,z]) => project(x, 0, z)!);
  polygon(c, '#529a53', ...inner.flatMap(p => [p.x, p.y]));
  const mound = project(0, 0, FIELD.MOUND_TO_PLATE)!;
  oval(c, '#d69864', mound.x, mound.y, 3 * mound.scale, Math.max(1, .51 * mound.scale));
  for (const side of [-1, 1]) {
    const end = Math.min(camZ - 1.3, FIELD.FENCE_LINE / Math.sqrt(2));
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
      oval(c, '#102a2670', p.x, p.y, height * .25, height * .073);
      drawPose(c, atlas, x === 0 ? 8 : 3, p.x, p.y, height);
      continue;
    }
    stroke(c, '#203945', .55 * s, p.x, p.y, p.x, p.y - 1.65 * s);
    stroke(c, '#f2ead1', .51 * s, p.x, p.y - .26 * s, p.x, p.y - 1.28 * s);
    oval(c, '#172e46', p.x, p.y - 1.58 * s, .26 * s, .21 * s);
  }
  // Distant limits of the outfield. Every strip uses the same curved fence as the simulation.
  c.beginPath();
  for (let a = -45; a < 45; a++) {
    const p = (angle: number, margin: number) => {
      const t = angle * Math.PI / 180, d = fenceDistanceAt(angle) - margin;
      return project(d * Math.sin(t), 0, d * Math.cos(t));
    };
    const a1 = p(a, 0), a2 = p(a + 1, 0), b1 = p(a, 5), b2 = p(a + 1, 5);
    if (a1 && a2 && b1 && b2) {
      c.moveTo(a1.x, a1.y); c.lineTo(a2.x, a2.y); c.lineTo(b2.x, b2.y); c.lineTo(b1.x, b1.y); c.closePath();
    }
  }
  c.fillStyle = '#c68c60'; c.fill();
  // Subtle fixed grass flecks in the player's vicinity.
  for (let z = Math.floor(camZ - 35); z < camZ - 5; z++) {
    const p = project(0, 0, z)!;
    if (p.y > h + 8 || z < 46) continue;
    for (let i = -12; i <= 12; i++) {
      const xi = i + Math.floor(camX / 2), n = xi * 11.8 + z * 3.5;
      const x = p.x + (xi * 2 + Math.sin(n)) * p.scale;
      if (x < 0 || x > w) continue;
      c.fillStyle = i % 2 ? '#e2ffaf22' : '#163d382b';
      c.fillRect(x, p.y + Math.cos(n) * .16 * p.scale, Math.max(.8, .075 * p.scale), Math.max(.7, .028 * p.scale));
    }
  }
  c.restore();
}

/** Articulated player in a 100-unit frame. Run cycle follows distance, not refresh rate. */
export function paintPlayer(c: Pen, x: number, y: number, height: number, speed: number,
  metres: number, heading: number, jump: number, dive: number, reach: number, lean: number) {
  const pace = Math.sin(metres * 2.55) * speed;
  const flight = dive < 0 ? 0 : clamp(Math.min(dive / .34, (1 - dive) / .28), 0, 1);
  const bend = (1 - reach) * .05 + .04 * Math.abs(pace);
  const s = height / 100;
  c.save();
  oval(c, '#092c315f', x - height * .07, y + s * 1.3, height * (.27 + flight * .26), s * 4.8);
  oval(c, '#07251f42', x, y + s * .7, s * 14, s * 2.6);
  c.translate(x, y - jump * height / 1.82);
  c.scale(s, s); c.rotate(heading * (1.35 * flight + .1 * speed));
  c.scale(1, 1 - bend);
  c.lineCap = c.lineJoin = 'round';
  for (const side of [-1, 1]) {
    const ankle = side * (14 + Math.abs(pace) * 7) - 10 * pace + jump * side * 6;
    const toe = -3 - Math.max(0, side * pace * 26) - jump * 11;
    const knee = side * (14 - 5 * pace);
    stroke(c, '#182f48', 9, knee, -27, ankle, toe);
    stroke(c, '#355875', 3, knee - 2, -22, ankle - 2, toe);
    stroke(c, '#9ba6b0', 14, side * 6, -49, knee, -26);
    stroke(c, '#fff8e6', 10, side * 6 - 1, -49, knee - 1, -27);
    stroke(c, '#697580', 1.5, side * 6 + side * 5, -49, knee + side * 5, -27);
    stroke(c, '#12243b', 6, ankle, toe, ankle + side * 6, toe);
    stroke(c, '#dbc9a7', 1.4, ankle, toe + 3, ankle + side * 6, toe + 3);
  }
  const fabric = c.createLinearGradient(-16, -73, 17, -58);
  fabric.addColorStop(0, '#d2dbe1'); fabric.addColorStop(.38, '#fffef5');
  fabric.addColorStop(.72, '#f4efe0'); fabric.addColorStop(1, '#9caeb9');
  polygon(c, fabric, -10, -50, -16, -75, -6, -81, 6, -81, 16, -75, 10, -50, 11, -44, -11, -44);
  stroke(c, '#122b46', 3, -11, -49, 11, -49);
  stroke(c, '#9eabb1', 1, -8, -52, 6, -55);
  c.fillStyle = '#153354'; c.font = '900 21px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('8', 0, -56);
  const raised = Math.max(reach, jump, flight);
  const elbow = -57 - raised * 32 + pace * 3;
  const glove = -49 - 62 * raised + 5 * pace;
  const gx = -23 - 9 * (1 - raised) + lean * 12;
  stroke(c, '#ac6137', 7.5, -13, -73, -23, elbow, gx, glove);
  stroke(c, '#203852', 8.2, -13, -73, -23, elbow);
  stroke(c, fabric, 11, -12, -74, -17, -70 - 10 * raised);
  stroke(c, '#203852', 8, 13, -73, 23, -60 + 7 * pace);
  stroke(c, '#dc945c', 7, 23, -60 + 7 * pace, 20 + 6 * pace, -46 - 14 * raised);
  stroke(c, fabric, 11, 12, -74, 17, -69);
  oval(c, '#512919', gx, glove, 10, 10);
  oval(c, '#bb6b35', gx, glove, 8.5, 9);
  for (let i = -1; i <= 1; i++) stroke(c, '#6b381b', 1.8, gx + 3 * i, glove, gx + 5 * i, glove - 7);
  stroke(c, '#edbb7e', 2, gx - 5, glove + 5, gx + 5, glove + 5);
  oval(c, '#d88a52', 0, -85, 9, 9);
  oval(c, '#242027', 0, -88, 8.2, 7.5);
  oval(c, '#142945', 0, -93, 10.5, 7.8);
  oval(c, '#335776', -2, -96, 6.8, 3);
  stroke(c, '#ffc96c', 1.6, -9, -91, 9, -91);
  c.restore();
}

export const FIELDER_ATLAS = 'assets/images/game/catch-fielder.webp';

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
function drawPose(c: Pen, atlas: HTMLImageElement, frame: number, x: number, y: number, height: number) {
  const unit = height * 1.86 / 224;
  if (frame >= DIVE) {
    const i = frame - DIVE;
    c.drawImage(atlas, 1680 + i % 3 * 192, 576 + Math.floor(i / 3) * 138, 192, 138,
      x - 96 * unit, y - 121 * unit, 192 * unit, 138 * unit);
  } else {
    c.drawImage(atlas, frame % 14 * 120, Math.floor(frame / 14) * 176, 120, 176,
      x - 60 * unit, y - 155 * unit, 120 * unit, 176 * unit);
  }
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
  oval(c, '#05262036', x - .07 * height, y + 1, spread + height * lift * .15, height * .06);
  oval(c, '#08271e62', x, y, spread * .86, height * .039 * (1 - lift * .68));
  if (ready) {
    const size = height * 1.86;
    c.drawImage(atlas, 1680, 0, 576, 576, x - size * .5, y - size * .7635, size, size);
  } else {
    drawPose(c, atlas, frame, x, y - lift * height / 1.82, height);
  }
}
