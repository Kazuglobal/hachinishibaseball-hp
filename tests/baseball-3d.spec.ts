import { expect, test } from '@playwright/test';
import { PITCH_TYPES } from '../src/components/game-center/shared/baseball-physics';
import { DeliveryPacing, plateTarget } from '../src/components/game-center/shared/delivery';
import { battingFrame, deliveryPhase } from '../src/components/game-center/shared/player-motion';
import { fieldTarget, incoming3D, plateLens } from '../src/components/game-center/shared/three-d/camera';
import { Joint as J, stud } from '../src/components/game-center/shared/three-d/skeleton';
import { at, cross, dot, len, mix, move, sub, unit, type V } from '../src/components/game-center/shared/three-d/space';
import { barrelRadius, GRIP, KNOB, swing, TIP } from '../src/components/game-center/shared/three-d/swing';
import { delivery3D, moundHeight, windup } from '../src/components/game-center/shared/three-d/windup';
import { catchMotion, receiver, receivePocket, timeToMitt } from '../src/components/game-center/shared/three-d/defense';
import { athlete } from '../src/components/game-center/shared/three-d/equipment';
import { WIDTH } from '../src/components/game-center/shared/three-d/surface';
import { withoutWebGL } from './canvas-fallback';
import { plateStage } from '../src/components/game-center/shared/three-d/stage';
import { pitchRotation } from '../src/components/game-center/shared/three-d/pitch';

const dist=(a:V,b:V)=>len(sub(a,b));
const hands=['right','left'] as const;

test('投打の途中の単発の停止だけを吸収し、常時低速の端末やメーターの時間を変えない',()=>{
  for(const hz of [24,30,60,90,120,144]){
    const pacing=new DeliveryPacing();
    for(let i=0;i<hz;i++)expect(pacing.stall(1000/hz,true)).toBe(0);
    expect(pacing.stall(182,true)).toBeCloseTo(182-1000/30);
    for(let i=0;i<10;i++)expect(pacing.stall(119,true)).toBe(0);
    for(let i=0;i<hz;i++)pacing.stall(1000/hz,true);
    expect(pacing.stall(752,false)).toBe(0);
    expect(pacing.stall(211,true)).toBe(0);
  }
});

test('3D投球で前足を接地させたまま骨盤、肩、肘、手の順に加速して投げ切る',()=>{
  for(const hand of hands) {
    const foot=(phase:number)=>at(windup(phase,0,hand).bones[J.ShoeL],...stud);
    const pivot=foot(.8);
    expect(pivot[1]).toBeCloseTo(moundHeight(pivot[0],pivot[2]),7);
    expect(foot(.44)[1]-foot(0)[1]).toBeGreaterThan(.42);
    const plant=windup(.8,0,hand);
    expect(dot(plant.bones[J.Hip].z,plant.bones[J.Chest].z)).toBeLessThan(.85);
    const fast=[J.Hip,J.Chest,J.UpperR,J.PalmR];
    const peaks=fast.map(()=>({time:-760,speed:0}));
    let last=windup(0,0,hand),slip=0,stretch=0,rotation=1,clearance=1;
    expect(delivery3D(1240)).toBe(1.98);
    expect(delivery3D(810)).toBeLessThan(deliveryPhase(810));
    for(let ms=-759;ms<=1240;ms++){
      const phase=delivery3D(ms);
      const pose=windup(phase,Math.sin(ms*.004),hand);
      const bones=pose.bones;
      if(phase>=.8 && phase<=1.63)slip=Math.max(slip,dist(at(bones[J.ShoeL],...stud),pivot));
      for(const j of [J.ThighL,J.ThighR,J.ShinL,J.ShinR,J.UpperR,J.LowerR,J.UpperL,J.LowerL]){
        const rest=[.438,.435,0,.438,.435,0,.318,.383,0,.315,.354][j-J.ThighR];
        stretch=Math.max(stretch,Math.abs(len(bones[j].y)-rest));
      }
      const handPoint=bones[J.PalmR].p;
      const thigh=bones[J.ThighL];
      const u=dot(sub(handPoint,thigh.p),thigh.y)/dot(thigh.y,thigh.y);
      clearance=Math.min(clearance,dist(handPoint,at(thigh,0,Math.max(0,Math.min(1,u)),0)));
      for(const j of [J.UpperR,J.LowerR,J.PalmR,J.PalmL,J.ShoeL,J.ShoeR,J.Head]){
        rotation=Math.min(rotation,dot(last.bones[j].x,bones[j].x));
      }
      fast.forEach((j,i)=>{
        const speed=1000*dist(bones[j].p,last.bones[j].p);
        if(ms<=0 && speed>peaks[i].speed)peaks[i]={time:ms,speed};
      });
      last=pose;
    }
    expect(slip).toBeLessThan(1e-6);
    expect(stretch).toBeLessThan(.004);
    expect(clearance).toBeGreaterThan(.15);
    expect(rotation).toBeGreaterThan(.99);
    expect(peaks[0].time).toBeLessThan(peaks[2].time);
    expect(peaks[2].time).toBeLessThan(peaks[3].time);
    expect(peaks[1].speed).toBeGreaterThan(peaks[0].speed);
    expect(peaks[2].speed).toBeGreaterThan(peaks[1].speed);
    expect(peaks[3].speed).toBeGreaterThan(26);
    expect(peaks[3].speed).toBeLessThan(46);
    expect(at(windup(1.35,0,hand).bones[J.ShoeR],...stud)[1]).toBeGreaterThan(.63);
  }
});

test('6球種・左右両投・両視点で球の始点は指先、終点は実際のコース',()=>{
  const actual={x:.76,y:-.41};
  for(const hand of hands) for(const view of ['box','mound'] as const) {
    const pitcher=windup(1,.87,hand);
    const origin=pitcher.bones[J.PalmR].p;
    const target=fieldTarget(view,plateTarget(actual));
    for(const pitch of Object.values(PITCH_TYPES)){
      expect(dist(incoming3D(view,pitch,actual,hand,482,0),origin)).toBeLessThan(.0001);
      expect(dist(incoming3D(view,pitch,actual,hand,482,1),target)).toBeLessThan(.0001);
    }
    for(const batter of hands){
      const camera=plateLens(view,{pitcher:hand,batter},480,360);
      const p=camera.project(target);
      expect(p.x).toBeCloseTo(240+plateTarget(actual).x*(view==='box'?129.6:120),4);
      expect(camera.project(origin).depth).toBeGreaterThan(0);
      expect(p.y).toBeCloseTo(view==='box'?108+(1.7-target[1])*129.6:24+(2.1-target[1])*120,4);
    }
  }
});

test('小画面でも手から離れる前後で白球の位置と半径をつなぐ',()=>{
  for(const hand of hands) for(const view of ['box','mound'] as const) for(const w of [268,320,390,960]){
    const point=windup(1,0,hand).bones[J.PalmR].p;
    const at=(phase:number)=>plateStage(w,w*.75,{
      view,hands:{pitcher:hand,batter:'right'},phase,idle:0,
      frame:battingFrame(-480,null,130),target:[0,.81,0],
      pitching:'classic',batting:'classic',jersey:8,
      ball:{point,radius:.0366,rotation:pitchRotation(PITCH_TYPES.fastball,hand,0)},
    });
    const held=at(1-1e-8).ball!, released=at(1);
    expect(dist(held.point,released.ball!.point)).toBeLessThan(.00001);
    expect(held.radius).toBeCloseTo(released.ball!.radius,6);
    expect(released.ball!.radius*released.camera.project(point).scale).toBeGreaterThanOrEqual(2);
  }
});

test('投打のカメラが一周し、画角に入る対戦相手、守備陣、走者を同じ時刻で表示する',()=>{
  const actors=new Set<number>(), runners=new Set<number>();
  for(const batter of hands) for(const pitcher of hands) {
    const stage=(angle:'pitcher'|'batter',orbit:number,elevation=0)=>plateStage(800,600,{
      view:'box',hands:{pitcher,batter},phase:.84,idle:0,angle,orbit,elevation,
      frame:battingFrame(-580,null,130),target:[0,.81,0],
      pitching:'gray-red',batting:'classic',jersey:8,runners:[8,6,3,9],
    });
    for(const side of ['pitcher','batter'] as const){
      const rig=stage(side,0);
      const focus=rig.actors.find(a=>a.role===side)!.rig.bones[J.Chest].p;
      const seen=new Set<string>();
      for(let i=0;i<=36;i++){
        const s=stage(side,i*Math.PI/18);
        expect(dist(s.actors.find(a=>a.role===side)!.rig.bones[J.Chest].p,focus)).toBeLessThan(1e-8);
        for(const person of s.actors){
          const {role,number,uniform}=person;
          if(role==='fielder')actors.add(number);
          if(role==='runner')runners.add(number);
          if(role==='pitcher')expect(dist(s.ball!.point,person.rig.bones[J.PalmR].p)).toBeLessThan(1e-8);
          if(role!=='umpire')expect(uniform).toBe(role==='batter'||role==='runner'?'classic':'gray-red');
          seen.add(role);
        }
      }
      for(const role of ['pitcher','batter','catcher','umpire'])expect(seen.has(role)).toBe(true);
      expect(dist(rig.camera.eye,stage(side,2*Math.PI).camera.eye)).toBeLessThan(1e-6);
      const above=stage(side,0,Math.PI/3);
      expect(above.camera.eye[1]).toBeGreaterThan(5.6);
      expect(above.camera.project(focus).depth).toBeGreaterThan(5);
      expect(above.camera.project(focus).y).toBeGreaterThan(100);
      expect(above.camera.project(focus).y).toBeLessThan(500);
    }
  }
  expect([...actors].sort()).toEqual([3,4,5,6,7,8,9]);
  expect([...runners].sort()).toEqual([3,6,9]);
});

test('一周と俯瞰の途中も、投手の手足と振り抜いたバットが画面の中に収まる',()=>{
  let margin=1;
  for(const hand of hands) for(const angle of ['pitcher','batter'] as const) {
    const moments:V[]=[];
    for(let ms=-700;ms<=900;ms+=13) {
      const pitcher=angle==='pitcher';
      const {bones}=pitcher?windup(delivery3D(ms),0,hand):
        swing(battingFrame(ms-470,ms-470,130),[0,.81,0],0,hand);
      moments.push(at(bones[J.Head],0,.151,0),bones[J.PalmR].p,bones[J.PalmL].p);
      for(const k of [J.ShoeR,J.ShoeL])moments.push(at(bones[k],...stud),at(bones[k],0,-.068,-.071));
      if(!pitcher)moments.push(at(bones[J.Bat],0,TIP,0));
    }
    for(let pan=0;pan<360;pan+=15) for(const tilt of [0,15,30,45,60]){
      const camera=plateLens('mound',{pitcher:hand,batter:hand},400,300,angle,pan*Math.PI/180,tilt*Math.PI/180);
      for(const point of moments) {
        const {x,y}=camera.project(point);
        margin=Math.min(margin,x/400,1-x/400,y/300,1-y/300);
      }
    }
  }
  expect(margin).toBeGreaterThan(.022);
});

test('握った球の縫い目が指先から連続し、球種と左右に応じて回転する',()=>{
  for(const pitch of Object.values(PITCH_TYPES)){
    const release=windup(1,0,'right').bones[J.PalmR];
    const held=pitchRotation(pitch,'right',0);
    const right=pitchRotation(pitch,'right',32);
    const left=pitchRotation(pitch,'left',32);
    let changed=0;
    for(const k of ['x','y','z'] as const){
      expect(dist(held[k],release[k])).toBeLessThan(1e-8);
      expect(dist(right[k],[-left[k][0],left[k][1],left[k][2]])).toBeLessThan(1e-8);
      expect(len(right[k])).toBeCloseTo(1,7);
      changed+=dist(right[k],held[k]);
    }
    expect(changed).toBeGreaterThan(.15);
    expect(dot(cross(right.x,right.y),right.z)).toBeCloseTo(1,7);
  }
  const straight=pitchRotation(PITCH_TYPES.fastball,'right',48);
  const curve=pitchRotation(PITCH_TYPES.curve,'right',48);
  expect(dist(straight.z,curve.z)).toBeGreaterThan(.5);
});

test('左右打席の全コースで両手の順序と間隔を保ち、バットと球の表面が接する',()=>{
  let miss=0,loose=0,fastest=0,turn=1,separation=10,helmet=10,stretch=0;
  for(const hand of hands) for(const x of [-.289,0,.289]) for(const y of [.5,.81,1.12]) {
    const target:V=[x,y,0];
    let prev=swing(battingFrame(-640,-640,130),target,0,hand);
    for(let t=-638;t<=802;t+=2) {
      const pose=swing(battingFrame(t,t,130),target,0,hand);
      const b=pose.bones,bar=b[J.Bat],trail=b[J.PalmR].p,lead=b[J.PalmL].p;
      loose=Math.max(loose,dist(at(bar,0,GRIP,0),trail),dist(at(bar,0,-GRIP,0),lead));
      const head=b[J.Head].p;
      const near=Math.max(KNOB, Math.min(TIP,dot(sub(head,bar.p),bar.y)));
      helmet=Math.min(helmet,dist(head,at(bar,0,near,0)));
      // Catch the two forearms crossing while returning the bat to the box.
      const line=unit(sub(b[J.UpperL].p,lead));
      for(let s=0;s<=1;s+=.1) {
        const point=mix(trail,b[J.UpperR].p,s);
        const closest=move(lead,line,Math.min(len(b[J.LowerL].y),Math.max(0,dot(sub(point,lead),line))));
        separation=Math.min(separation,dist(point,closest));
      }
      for(const j of [J.PalmR,J.PalmL,J.Bat]) {
        fastest=Math.max(fastest,dist(prev.bones[j].p,b[j].p)*500);
        turn=Math.min(turn,dot(prev.bones[j].x,b[j].x));
      }
      for(const j of [J.UpperR,J.UpperL,J.LowerR,J.LowerL]){
        const length=(j===J.UpperR || j===J.UpperL) ? .314 : .351;
        stretch=Math.max(stretch,Math.abs(len(b[j].y)-length));
      }
      if(t===0){
        miss=Math.max(miss,dist(pose.sweetSpot,target));
        expect(dist(pose.barrelCenter,target)).toBeCloseTo(barrelRadius(pose.station)+.0366,6);
        expect(dot(sub(target,pose.barrelCenter),bar.y)).toBeCloseTo(0,5);
        expect(pose.barrelCenter[2]).toBeLessThan(0);
        const print=b[J.Chest];
        expect(dot(cross(print.x,print.y),print.z)).toBeCloseTo(1,5);
      }
      prev=pose;
    }
  }
  expect(loose).toBeLessThan(1e-6);
  expect(miss).toBeLessThan(1e-6);
  expect(stretch).toBeLessThan(.003);
  expect(fastest).toBeLessThan(20);
  expect(turn).toBeGreaterThan(.975);
  expect(separation).toBeGreaterThan(.061);
  expect(helmet).toBeGreaterThan(.147);
});

test('打球を押し出してから腕をたたみ、左右とも前腕を反転させない',()=>{
  for(const hand of hands){
    const angles=(t:number)=>{
      const b=swing(battingFrame(t,t,130),[0,.81,0],0,hand).bones;
      const flex=(a:J,bone:J)=>Math.acos(-dot(unit(b[a].y),unit(b[bone].y)))*180/Math.PI;
      return {front:flex(J.UpperL,J.LowerL),back:flex(J.UpperR,J.LowerR)};
    };
    const attack=angles(-30),hit=angles(0),drive=angles(26),finish=angles(99);
    expect(hit.front).toBeGreaterThan(attack.front+20);
    expect(hit.front).toBeGreaterThan(hit.back+19);
    expect(drive.front).toBeGreaterThan(150);
    expect(drive.front).toBeLessThan(165);
    expect(finish.front).toBeLessThan(drive.front-42);
  }
});

test('高低・内外に構える捕手は腕を伸ばし過ぎず、バットと交差せず球を受ける',()=>{
  let gap=10,stretch=0;
  for(const hand of hands)for(const x of [-.65,-.29,0,.29,.65])for(const y of [.17,.5,.81,1.12,1.42]){
    const aim:V=[x,y,0];
    const idle=catchMotion(aim,470,0,0,false);
    const catcher=receiver(idle,0,false,hand);
    for(const elapsed of [0,39,70,160]){
      const state=catchMotion(aim,470,elapsed,0,false);
      const b=receiver(state,.4,false,hand).bones;
      stretch=Math.max(stretch,Math.abs(len(b[J.UpperL].y)-.32),Math.abs(len(b[J.LowerL].y)-.36));
    }
    const nearby=[catcher.bones[J.PalmL].p,catcher.bones[J.Head].p,...catcher.knees];
    for(let ms=-130;ms<=99;ms+=3){
      const bat=swing(battingFrame(ms,ms,130),aim,0,hand).bones[J.Bat];
      for(const p of nearby){
        const station=Math.max(KNOB,Math.min(TIP,dot(sub(p,bat.p),bat.y)));
        gap=Math.min(gap,dist(p,at(bat,0,station,0)));
      }
    }
  }
  expect(stretch).toBeLessThan(.003);
  expect(gap).toBeGreaterThan(.235);
  const aim:V=[.21,.716,0];
  for(const flight of [372,470,611]){
    const time=timeToMitt(flight);
    const contact=catchMotion(aim,flight,time,0,false);
    const held=catchMotion(aim,flight,time+39,0,false);
    expect(contact.close).toBe(0);
    expect(contact.recoil).toBe(0);
    expect(held.close).toBeGreaterThan(0);
    expect(receivePocket(held)[2]).toBeLessThan(receivePocket(contact)[2]-.085);
    expect(catchMotion(aim,flight,time+118,0,true).recoil).toBe(0);
  }
});

test('全役割の高精細・遠景メッシュは有限で有効な頂点と関節だけを参照する',()=>{
  for(const role of ['batter','pitcher','fielder','catcher','umpire','runner'] as const) {
    for(const detail of [false,true]){
      const {vertices,indices}=athlete(role,detail);
      expect(vertices.every(Number.isFinite)).toBeTruthy();
      expect(indices.length%3).toBe(0);
      expect(indices.every(i=>i<vertices.length/WIDTH)).toBeTruthy();
      let invalid=0;
      for(let i=0;i<vertices.length;i+=WIDTH){
        const w=vertices[i+7],a=vertices[i+8],b=vertices[i+9];
        if(w<0||w>1||a<0||b<0||a>J.PocketL||b>J.PocketL)invalid++;
      }
      expect(invalid).toBe(0);
    }
  }
});

test('WebGL 2が無効な端末でも投球ゲームを開始して配球できる',async({page})=>{
  await withoutWebGL(page);
  const crew=page.waitForResponse(r=>r.url().endsWith('/plate-crew.webp'));
  await page.goto('/game/pitching',{waitUntil:'domcontentloaded'});
  await expect(page.locator('main canvas').first()).toHaveAttribute('data-renderer','canvas');
  expect((await crew).ok()).toBe(true);
  await page.getByRole('button',{name:/START GAME/}).tap();
  await page.getByRole('button',{name:/ストレート/}).first().tap();
  await expect(page.getByRole('button',{name:'真ん中'}).first()).toBeEnabled();
});

// Observe the GPU uploads and visible canvas in the browser. The app does
// not expose simulation state, force a result or read pixels every frame.
for(const slug of ['homerun','pitching','catch']) {
  test('WebGL 2 で試合画面の立体選手が動く '+slug,async({page})=>{
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(bones=>{
      if(typeof WebGL2RenderingContext==='undefined')return;
      const gl=WebGL2RenderingContext.prototype;
      const original=gl.uniformMatrix4fv;
      const capture={uploads:0,poses:[] as number[][],gl:undefined as WebGL2RenderingContext|undefined};
      Object.assign(window,{capture});
      gl.uniformMatrix4fv=function(this:WebGL2RenderingContext,...args:Parameters<typeof original>){
        const m=args[2];
        if((m instanceof Float32Array || Array.isArray(m)) &&
            m.length===bones*16 && Math.hypot(m[0],m[1],m[2])>.94){
          capture.gl=this;
          capture.uploads++;
          if(capture.poses.length<2000) capture.poses.push(Array.from(m));
        }
        return Reflect.apply(original,this,args);
      };
    },J.PocketL+1);
    await page.goto('/game/'+slug,{waitUntil:'domcontentloaded'});
    const canvas=page.locator('main canvas').first();
    const button=(name:string|RegExp)=>page.getByRole('button',{name}).first();
    await expect(button(/START GAME/)).toBeVisible();
    await expect(canvas).toHaveAttribute('data-renderer','webgl2');
    await button(/START GAME/).tap();
    if(slug==='pitching'){
      await button(/ストレート/).tap();
      await button('真ん中').tap();
      await button(/STOP/).tap();
      await page.waitForTimeout(289);
      await button(/STOP/).tap();
    } else if(slug==='catch'){
      await button('ジャンプ').tap();
    }
    const positions=async()=>page.evaluate(({hand,hip,lead,bar,shoe})=>{
      const data=(window as unknown as {capture:{poses:number[][]}}).capture;
      let pitch=0,step=0,arc=0,planes=0,gripError=0;
      for(const m of data.poses) {
        const h=hip*16+12, p=hand*16+12,b=bar*16, l=lead*16+12;
        if(Math.abs(m[h])<.89 && m[h+2]>15 && m[h+2]<19) {
          pitch=Math.max(pitch,m[p+1]);
          step=Math.max(step,m[shoe*16+13]);
        }
        if(Math.abs(m[h])>.48 && Math.abs(m[h+2])<1) {
          planes++;
          arc=Math.max(arc,m[b+4]);
          for(let k=0;k<3;k++){
            const err=m[p+k]-m[l+k]-m[b+4+k]*.094;
            gripError=Math.max(gripError,Math.abs(err));
          }
        }
        if(m[h+2]>48 && m[h+2]<133)step=Math.max(step,m[shoe*16+13]);
      }
      return {pitch,step,arc,planes,gripError};
    },{hand:J.PalmR,lead:J.PalmL,hip:J.Hip,bar:J.Bat,shoe:J.ShoeL});
    if(slug==='homerun') {
      await button(/SWING/).tap();
      await expect.poll(async()=> (await positions()).arc).toBeGreaterThan(.2);
    }
    if(slug==='catch')await expect.poll(async()=> (await positions()).step).toBeGreaterThan(.35);
    else {
      await expect.poll(async()=> (await positions()).pitch).toBeGreaterThan(1.65);
      const result=await positions();
      expect(result.planes).toBeGreaterThan(3);
      expect(result.gripError).toBeLessThan(1e-5);
    }
    const colors=await canvas.evaluate((c:HTMLCanvasElement)=>{
      const px=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;
      const distinct=new Set<number>();
      for(let i=0;i<px.length;i+=4*217)distinct.add(px[i]*65536+px[i+1]*256+px[i+2]);
      return distinct.size;
    });
    expect(colors).toBeGreaterThan(60);
    expect(errors).toEqual([]);
  });
}

test('GPUコンテキストが失われても2Dに退避し、復旧後は3Dに戻る',async({page})=>{
  await page.addInitScript(()=>{
    const proto=HTMLCanvasElement.prototype, original=proto.getContext;
    proto.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){
      const gl=Reflect.apply(original,this,[type,...args]);
      if(type==='webgl2' && gl)Object.assign(window,{gameGL:gl});
      return gl;
    } as typeof original;
  });
  await page.goto('/game/homerun',{waitUntil:'domcontentloaded'});
  const canvas=page.locator('main canvas').first();
  await expect(canvas).toHaveAttribute('data-renderer','webgl2');
  const supported=await page.evaluate(()=>{
    const gl=(window as unknown as {gameGL:WebGL2RenderingContext}).gameGL;
    const loss=gl.getExtension('WEBGL_lose_context');
    if(!loss)return false;
    Object.assign(window,{loss});
    loss.loseContext();
    return true;
  });
  test.skip(!supported,'WEBGL_lose_context is unavailable in this browser');
  await expect(canvas).toHaveAttribute('data-renderer','canvas');
  await page.evaluate(()=>(window as unknown as {loss:WEBGL_lose_context}).loss.restoreContext());
  await expect(canvas).toHaveAttribute('data-renderer','webgl2');
});
