import { withoutWebGL } from './canvas-fallback';
import {expect,test} from '@playwright/test';
import {
  FIELD, PITCH_TYPES, SCHOOL_FIELD, fenceDistanceAt, pitchFlightTime, resolveBattedBall,
} from '../src/components/game-center/shared/baseball-physics';
import { buildPark } from '../src/components/game-center/shared/three-d/park';
import { Ground } from '../src/components/game-center/shared/three-d/park-mesh';
import { MOTTO } from '../src/components/game-center/shared/three-d/school-signs';
import { opposingUniform } from '../src/components/game-center/shared/uniform-preference';
import { limitOutfield } from '../src/components/game-center/games/catch-fly/catch-dynamics';
import { appearance, completePlate, createMatch, matchSnapshot, restoreMatch } from '../src/components/game-center/games/match/match-rules';
import { restorePlay,validReplay } from '../src/components/game-center/games/match/replay-record';

test('学校の中堅115m・両翼93mを3Dフェンス、標識、外野の移動範囲で共有する',()=>{
  const {vertices:school}=buildPark('school');
  expect(school.every(Number.isFinite)).toBe(true);
  const mesh:number[][]=[],signs:number[][]=[];
  // Packed park vertices are XYZ, material, RGB, UV. Four corners of
  // each panel are sent to the GPU as two triangles.
  for(let i=0;i<school.length;i+=9){
    const kind=school[i+3];
    if(kind===Ground.Mesh)mesh.push([school[i],school[i+1],school[i+2]]);
    if(kind===Ground.Sign && i%54===0) signs.push([school[i],school[i+1],school[i+2]]);
    if(kind===Ground.Stands || kind===Ground.Tier)throw Error('学校の外野にスタンドがあります');
  }
  expect(MOTTO.join('　')).toBe('明るく　礼儀正しく　かっこよく');
  expect(signs).toHaveLength(1+3+MOTTO.join('').length);
  for(const angle of [-45,-22.5,0,22.5,45]){
    const d=fenceDistanceAt(angle,'school'), rad=angle*Math.PI/180;
    if(angle===0 || Math.abs(angle)===45) {
      expect(d).toBe(angle===0?115:93);
      expect(fenceDistanceAt(angle,'night')).toBe(angle===0?118:92);
    }
    expect(mesh.some(([x,y,z])=>Math.hypot(x-d*Math.sin(rad),y-SCHOOL_FIELD.FENCE_HEIGHT,
      z-d*Math.cos(rad))<.001)).toBe(true);
  }
  expect(limitOutfield(0,140,.65,'school').z).toBeCloseTo(114.35);
  expect(limitOutfield(0,140,.65,'night').z).toBeCloseTo(117.35);
  expect(fenceDistanceAt(0)).toBe(FIELD.FENCE_CENTER);
});

test('同じ弾道でも学校と旧球場のフェンス位置で結果が変わり、保存と再生で一致する',()=>{
  const state=createMatch({innings:3,userSide:0,fielding:'manual',level:'standard'});
  for (const venue of ['school','night',undefined] as const) {
    for(const sprayAngleDeg of [0,-45,45]) {
      const play=resolveBattedBall({whiff:false,exitVelocityKmh:sprayAngleDeg===0?156:133,
        launchAngleDeg:29,sprayAngleDeg,backspin:1,quality:.78},()=>.91,undefined,venue);
      expect(play.outcome).toBe((venue==='school')===(sprayAngleDeg===0)?'homerun':'double');
      if(play.outcome==='double')expect(play.trajectory!.distance).toBe(fenceDistanceAt(sprayAngleDeg,venue));
      play.delivery={view:'box',pitch:PITCH_TYPES.fastball,speed:140,flightMs:pitchFlightTime(140)*1000,
        actual:{x:0,y:0},aim:{x:0,y:0},hands:{pitcher:'right',batter:'right'},jersey:1,timingMs:0,windupMs:1120};
      const saved=matchSnapshot(completePlate(state,appearance(play.outcome,1,play)));
      const atBat=restoreMatch(saved)!.last!.atBat;
      const replay=restorePlay(state,atBat)!;
      expect(replay.venue).toBe(venue??'night');
      expect(replay.outcome).toBe(play.outcome);
      expect(replay.trajectory!.path.at(-1)).toEqual(play.trajectory!.path.at(-1));
      expect(validReplay({...atBat.replay!,venue:'unknown' as 'school'})).toBe(false);
    }
  }
  expect(opposingUniform('gray-red')).toBe('classic-pinstripe');
  expect(opposingUniform('classic-pinstripe')).toBe('gray-red');
});

test('球場を変えると表紙と案内画像が切り替わり、再読込後も甲子園の選択が残る',async({page})=>{
  await page.goto('/game');
  const imageFiles=async()=>page.locator('app-game-photo img').evaluateAll(
    (items:HTMLImageElement[])=>items.map(img=>img.src.split('/').pop()));
  const scenes=['matchup','hitter','pitcher','fielder'];
  await expect.poll(imageFiles).toEqual(scenes.map(scene=>'school-'+scene+'.webp'));
  await page.getByRole('button',{name:'甲子園',exact:true}).tap();
  await expect.poll(imageFiles).toEqual(scenes.map(scene=>'koshien-'+scene+'.webp'));
  await page.reload();
  await expect(page.getByRole('button',{name:'甲子園',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.locator('a.match-link').tap();
  await expect.poll(imageFiles).toEqual(['koshien-matchup.webp']);
  await page.locator('summary').filter({hasText:'球場・投打の設定'}).tap();
  await page.getByRole('button',{name:'学校グラウンド'}).tap();
  await expect.poll(imageFiles).toEqual(['school-matchup.webp']);
});


test('3Dで胸章・帽子・ヘルメットと校舎を見て、選んだユニフォームで打席へ進む',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.setViewportSize({width:320,height:568});
  await page.goto('/game');
  const open=page.getByRole('button',{name:'3Dで見る'});
  const view=page.getByRole('dialog',{name:'ユニフォーム・球場'});
  const button=(name:string)=>view.getByRole('button',{name,exact:true});
  const screen=view.locator('canvas');
  const snapshot=()=>screen.evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await expect(page.locator('app-kit-viewer')).toHaveCount(0);
  await open.tap();
  await expect(screen).toHaveAttribute('data-renderer','webgl2');
  await expect(button('上半身')).toHaveAttribute('aria-pressed','true');
  await expect(button('白×紺')).toHaveAttribute('aria-pressed','true');
  const first=await snapshot();
  await button('帽子').tap();
  await expect.poll(async()=>(await snapshot())!==first).toBe(true);
  const white=await snapshot();
  await button('グレー×赤').tap();
  await expect.poll(async()=>(await snapshot())!==white).toBe(true);
  await button('打者').tap();
  await expect(button('ヘルメット')).toHaveAttribute('aria-pressed','true');
  await button('全身').tap();
  const box=(await screen.boundingBox())!;
  const y=box.y+box.height*.52;
  await page.mouse.move(box.x+box.width*.75,y);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.45,y,{steps:6});
  await page.mouse.up();
  await expect(screen).toHaveAttribute('aria-label',/打者.*-6[2-4]度/);
  await button('正面に戻す').tap();
  await expect(screen).toHaveAttribute('aria-label',/回転角 0度/);
  await button('グラウンド').tap();
  await button('校舎').tap();
  await expect(screen).toHaveAttribute('aria-label',/学校グラウンド.*-73度/);
  await page.setViewportSize({width:568,height:320});
  await expect.poll(()=>view.evaluate(el=>Math.max(el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight))).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('app-kit-viewer')).toHaveCount(0);
  await expect(page.getByRole('radio',{name:'グレー×赤'})).toBeChecked();
  await open.tap();
  await expect(button('グレー×赤')).toHaveAttribute('aria-pressed','true');
  await button('閉じる').tap();
  await page.locator('a[href="/game/homerun"]').tap();
  await expect(page.locator('main canvas').first()).toHaveAttribute('data-renderer','webgl2');
  expect(errors).toEqual([]);
});

test('3Dを使えない端末でもプレビューを閉じて2Dで遊べる',async({page})=>{
  await withoutWebGL(page);
  await page.goto('/game');
  await page.getByRole('button',{name:'3Dで見る'}).tap();
  await expect(page.getByRole('dialog')).toContainText('試合は2Dで遊べます');
  await page.getByRole('button',{name:'閉じる'}).tap();
  await page.locator('a[href="/game/pitching"]').tap();
  await expect(page.locator('main canvas').first()).toHaveAttribute('data-renderer','canvas');
});

test('外野の画像は寸法が判明しても読み込み完了までGPUに送らず、完了時に一度だけ描画する',async({page})=>{
  let resume!:()=>void;
  const pending=new Promise<void>(resolve=>{resume=resolve;});
  await page.route('**/school-wings.webp',async route=>{
    await pending;
    await route.continue();
  });
  await page.addInitScript(()=>{
    // Image headers can report a size while the compressed body is in flight.
    const image=HTMLImageElement.prototype;
    const isWings=(img:HTMLImageElement)=>img.src.endsWith('/school-wings.webp');
    for(const [key,size] of Object.entries({naturalWidth:2048,naturalHeight:758})){
      const original=Object.getOwnPropertyDescriptor(image,key)!.get!;
      Object.defineProperty(image,key,{get(this:HTMLImageElement){
        return isWings(this)&&!this.complete ? size : original.call(this);
      }});
    }
    const uploads:boolean[]=[];
    Object.assign(window,{uploads});
    const gl=WebGL2RenderingContext.prototype;
    const original=gl.texImage2D;
    gl.texImage2D=function(this:WebGL2RenderingContext,...args:unknown[]){
      const source=args[5];
      if(source instanceof HTMLImageElement && isWings(source))uploads.push(source.complete);
      return Reflect.apply(original,this,args);
    };
  });
  const uploads=()=>page.evaluate(()=>(window as unknown as {uploads:boolean[]}).uploads);
  await page.goto('/game');
  const view=page.getByRole('dialog');
  try {
    await page.getByRole('button',{name:'3Dで見る'}).tap();
    await expect(view.locator('canvas')).toHaveAttribute('data-renderer','webgl2');
    await view.getByRole('button',{name:'グラウンド'}).tap();
    expect(await uploads()).toEqual([]);
  } finally {
    resume();
  }
  await expect.poll(uploads).toEqual([true]);
  await view.getByRole('button',{name:'右翼'}).tap();
  await expect(view.locator('canvas')).toHaveAttribute('aria-label',/回転角 44度/);
  expect(await uploads()).toEqual([true]);
});
