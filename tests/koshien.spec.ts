import {expect, test} from '@playwright/test';
import { fenceDistanceAt, KOSHIEN_FIELD, FIELD, PITCH_TYPES, pitchFlightTime, resolveBattedBall } from '../src/components/game-center/shared/baseball-physics';
import { buildCity, buildPark } from '../src/components/game-center/shared/three-d/park';
import { Ground } from '../src/components/game-center/shared/three-d/park-mesh';
import { limitOutfield } from '../src/components/game-center/games/catch-fly/catch-dynamics';
import { appearance, completePlate, createMatch, matchSnapshot, restoreMatch } from '../src/components/game-center/games/match/match-rules';
import { restorePlay } from '../src/components/game-center/games/match/replay-record';
import { flightView } from '../src/components/game-center/shared/broadcast-camera';
import { withoutWebGL } from './canvas-fallback';

test('甲子園のフェンス、両翼・左右中間の守備限界、記録は同じ寸法を使う',()=>{
  const {vertices:mesh}=buildPark('koshien');
  expect(mesh.every(Number.isFinite)).toBe(true);
  expect(KOSHIEN_FIELD.FENCE_HEIGHT).toBe(2.6);
  const wall:number[][]=[];
  for(let i=0;i<mesh.length;i+=9){
    if(mesh[i+3]===Ground.Fence)wall.push([mesh[i],mesh[i+1],mesh[i+2]]);
  }
  for(const angle of [-45,-33.75,-22.5,0,22.5,33.75,45]){
    const r=fenceDistanceAt(angle,'koshien'), t=angle*Math.PI/180;
    if(Math.abs(angle)===45)expect(r).toBe(95);
    else if(Math.abs(angle)<=22.5)expect(r).toBe(118);
    else {expect(r).toBeLessThan(118);expect(r).toBeGreaterThan(95);}
    expect(wall.some(([x,y,z])=>Math.hypot(x-r*Math.sin(t),y-2.6,z-r*Math.cos(t))<.001)).toBe(true);
    // The catch drill controls the centre fielder within a 96 m corridor.
    if(Math.abs(angle)<=22.5){
      const stop=limitOutfield(120*Math.sin(t),120*Math.cos(t),.65,'koshien');
      expect(Math.hypot(stop.x,stop.z)).toBeCloseTo(r-.65);
    }
  }
  expect(fenceDistanceAt(45,'night')).toBe(FIELD.FENCE_LINE);
  expect(fenceDistanceAt(45,'school')).toBe(93);
});

test('打球追跡では客席と外野の照明塔を保ち、銀傘と市街地を視界から外す',()=>{
  const {vertices,flightCount}=buildPark('koshien');
  const city=buildCity();
  expect(city.every(Number.isFinite)).toBe(true);
  const has=(a:Float32Array,kind:Ground)=>a.some((v,i)=>i%9===3&&v===kind);
  expect(flightCount%6).toBe(0);
  const bowl=vertices.subarray(0,flightCount*9);
  expect(has(bowl,Ground.Stands)).toBe(true);
  expect(has(bowl,Ground.Lamps)).toBe(true);
  expect(has(bowl,Ground.Roof)).toBe(false);
  expect(has(vertices,Ground.Roof)).toBe(true);
  expect(has(vertices,Ground.City)).toBe(false);
  expect(has(city,Ground.City)).toBe(true);
  for(const angle of [-45,0,45]){
    const lineDrive=resolveBattedBall({whiff:false,exitVelocityKmh:150,launchAngleDeg:27,
      sprayAngleDeg:angle,backspin:1,quality:.82},()=>.94,undefined,'koshien');
    for(const time of [0,.5,.85,1]){
      const view=flightView(lineDrive,time,812,518);
      expect(Math.abs(view.offset)).toBeLessThanOrEqual(14);
      expect(view.ball.x).toBeGreaterThan(0);
      expect(view.ball.x).toBeLessThan(812);
    }
  }
});

test('甲子園の左翼線と旧球場で結果が分かれる打球を記録から再生できる',()=>{
  const state=createMatch({innings:3,userSide:0,fielding:'manual',level:'standard'});
  for(const venue of ['night','koshien'] as const){
    const play=resolveBattedBall({whiff:false,exitVelocityKmh:133,launchAngleDeg:29,sprayAngleDeg:-45,
      backspin:1,quality:.78},()=>.91,undefined,venue);
    expect(play.outcome).toBe(venue==='night'?'homerun':'double');
    play.delivery={view:'box',pitch:PITCH_TYPES.fastball,speed:140,flightMs:pitchFlightTime(140)*1000,
      actual:{x:0,y:0},aim:{x:0,y:0},hands:{pitcher:'right',batter:'right'},jersey:1,timingMs:0,windupMs:1120};
    const saved=matchSnapshot(completePlate(state,appearance(play.outcome,1,play)));
    const replay=restorePlay(state,restoreMatch(saved)!.last!.atBat)!;
    expect(replay.venue).toBe(venue);
    expect(replay.outcome).toBe(play.outcome);
    expect(replay.trajectory!.path.at(-1)).toEqual(play.trajectory!.path.at(-1));
  }
});

test('甲子園のリンクからそのまま対戦でき、保存していた球場を勝手に上書きしない',async({page})=>{
  const venue=page.getByRole('button',{name:'甲子園',exact:true});
  await page.goto('/game?venue=koshien');
  await expect(venue).toHaveAttribute('aria-pressed','true');
  await page.locator('a.game-card[href="/game/homerun"]').tap();
  await expect(venue).toHaveAttribute('aria-pressed','true');
  await page.goto('/game');
  await expect(venue).toHaveAttribute('aria-pressed','false');
  await page.goto('/game?venue=koshien');
  await page.getByRole('button',{name:'学校グラウンド'}).tap();
  await expect(page).toHaveURL(/\/game$/);
  await page.reload();
  await expect(venue).toHaveAttribute('aria-pressed','false');
});

test('旧ナイターの選択を昼の甲子園へ引き継ぎ、銀傘と球場全体を3Dで見渡す',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().includes('/game/night-'))errors.push(r.url())});
  await page.addInitScript(()=>{if(!localStorage.getItem('hachinishi.game.venue.v1'))
    localStorage.setItem('hachinishi.game.venue.v1','night')});
  await page.goto('/game');
  await expect(page.getByRole('button',{name:'甲子園',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('ナイター')).toHaveCount(0);
  await page.getByRole('button',{name:'甲子園を3Dで見る'}).tap();
  const dialog=page.getByRole('dialog'), screen=dialog.locator('canvas');
  await expect(screen).toHaveAttribute('data-renderer','webgl2');
  const previous=new Set<string>();
  for(const name of ['本塁','左翼','中堅','右翼','銀傘','全景']){
    const btn=dialog.getByRole('button',{name,exact:true});
    await btn.tap();
    await expect(btn).toHaveAttribute('aria-pressed','true');
    await expect(screen).toHaveAttribute('aria-label',new RegExp('甲子園.*'+name));
    await screen.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
    const data=await screen.evaluate(c=>(c as HTMLCanvasElement).toDataURL());
    expect(previous.has(data)).toBe(false);
    previous.add(data);
  }
  await dialog.getByRole('button',{name:'右に回転'}).tap();
  await expect(screen).toHaveAttribute('aria-label',/全景.*30度/);
  await page.setViewportSize({width:568,height:320});
  await expect.poll(()=>dialog.evaluate(el=>Math.max(el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight))).toBe(0);
  await dialog.getByRole('button',{name:'閉じる'}).tap();
  await page.getByRole('button',{name:'学校グラウンド'}).tap();
  await page.reload();
  await expect(page.getByRole('button',{name:'学校グラウンド'})).toHaveAttribute('aria-pressed','true');
  expect(errors).toEqual([]);
});

test('WebGLなしでも甲子園の打席・外野・バックネットが明るい球場に切り替わる',async({page})=>{
  await withoutWebGL(page);
  const issues:string[]=[],seen=new Set<string>();
  page.on('pageerror',err=>issues.push(err.message));
  page.on('response',r=>{const name=r.url().split('/').pop()!;
    if(name.startsWith('night-'))issues.push(name);
    if(name.startsWith('koshien-')&&r.ok())seen.add(name);
  });
  await page.addInitScript(()=>localStorage.setItem('hachinishi.game.venue.v1','koshien'));
  for(const [slug,backdrop] of [['homerun','outfield'],['pitching','backstop'],['catch','infield']]){
    await page.goto('/game/'+slug);
    await expect(page.getByRole('button',{name:'甲子園',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:/START GAME/}).first().tap();
    await expect(page.locator('main canvas').first()).toHaveAttribute('data-renderer','canvas');
    await expect.poll(()=>seen.has('koshien-'+backdrop+'.webp')).toBe(true);
  }
  expect(issues).toEqual([]);
});
