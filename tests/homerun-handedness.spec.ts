import { withoutWebGL } from './canvas-fallback';
import { expect, test } from '@playwright/test';
import { breakOffsetAt, computeContact, FIELD, PITCH_TYPES, type ContactInput } from '../src/components/game-center/shared/baseball-physics';
import { pitcherPose, batterPose, BARREL } from '../src/components/game-center/shared/player-motion';
import { choosePitch, contactForBatter, pitchFlightX, randomStream } from '../src/components/game-center/games/homerun-challenge/batting';

test('左投げは離球と横変化を反転し、本塁の狙いは変えない', () => {
  const release=pitcherPose(1).hand[0]/100;
  const target=FIELD.ZONE_WIDTH*.29;
  const right=(p:number)=>pitchFlightX(release,target,breakOffsetAt(PITCH_TYPES.slider,p).x,p,'right');
  const left=(p:number)=>pitchFlightX(release,target,breakOffsetAt(PITCH_TYPES.slider,p).x,p,'left');
  expect(right(0)).toBe(-.35);
  expect(left(0)).toBe(.35);
  expect(right(1)).toBeCloseTo(target,12);
  expect(left(1)).toBeCloseTo(target,12);
  for (const p of [.08,.22,.55,.81,.97]) {
    const brk=breakOffsetAt(PITCH_TYPES.slider,p).x;
    const rightLine=release+(target-release)*p;
    const leftLine=-release+(target+release)*p;
    expect(right(p)).toBe(rightLine-brk);
    expect(right(p)-rightLine).toBeCloseTo(-(left(p)-leftLine),12);
  }
});

test('左右の打席で内外角の実際の照準にバットの芯が重なる',()=>{
  for (const sign of [1,-1]) {
    const stance=-.85*sign;
    for (const x of [-FIELD.ZONE_WIDTH/2,0,FIELD.ZONE_WIDTH/2]) for (const height of [31.4,81,130.6]) {
      const p=batterPose(1,1,sign*(x-stance)*100,height);
      const sweetX=p.grip[0]+BARREL*(p.tip[0]-p.grip[0]);
      const sweetY=p.grip[1]+BARREL*(p.tip[1]-p.grip[1]);
      expect(stance+sign*sweetX/100).toBeCloseTo(x,10);
      expect(sweetY).toBeCloseTo(-height,10);
    }
  }
});

test('左打ちは引っ張りと流し打ちが逆になる。右打ちと乱数の消費数は同じ',()=>{
  const seed=61823;
  for (const timingErrorMs of [-21,21]) {
    const input:ContactInput={timingErrorMs,verticalMissCm:-1.25,horizontalMissCm:4.5,pitchSpeedKmh:135};
    const rightRng=randomStream(seed), leftRng=randomStream(seed), originalRng=randomStream(seed);
    const right=contactForBatter(input,'right',rightRng);
    const left=contactForBatter({...input,horizontalMissCm:-4.5},'left',leftRng);
    expect(right).toEqual(computeContact(input,originalRng));
    expect(left.sprayAngleDeg).not.toBe(0);
    expect(left).toEqual({...right,sprayAngleDeg:-right.sprayAngleDeg});
    // Swing direction never mutates nor reseeds the sequence used by the replay.
    for(const atBat of [1,2,3,4,5]) {
      expect(choosePitch(atBat,0,0,rightRng)).toEqual(choosePitch(atBat,0,0,leftRng));
    }
    expect(leftRng()).toBe(rightRng());
  }
});

test('実描画で左打者が反対側へ立ち、ユニフォームの文字は読める', async ({page})=>{
  await withoutWebGL(page);
  await page.addInitScript(()=>{
    // The classic jersey uses canvas lettering. The two photo kits use traced paths.
    localStorage.setItem('hachinishi.game.uniform.v1','classic');
    Object.defineProperty(window,'kitLabel',{value:{x:0,width:0,determinant:0}});
    const proto=CanvasRenderingContext2D.prototype;
    const original=proto.fillText;
    proto.fillText=function(value,x,y,maxWidth){
      if(value==='NISHI'){
        const m=this.getTransform();
        Object.assign((window as Window & {kitLabel?:object}).kitLabel!, {
          x:m.a*x+m.c*y+m.e,width:this.canvas.width,determinant:m.a*m.d-m.b*m.c,
        });
      }
      if(maxWidth===undefined) return original.call(this,value,x,y);
      return original.call(this,value,x,y,maxWidth);
    };
  });
  await page.goto('/game/homerun');
  const kit=()=>page.evaluate(()=>{
    const {x,width,determinant}=(window as Window & {kitLabel?:{x:number;width:number;determinant:number}}).kitLabel!;
    return {side:Math.sign(x-width/2),determinant};
  });
  await expect.poll(async ()=>(await kit()).side).toBe(-1);
  expect((await kit()).determinant).toBeGreaterThan(0);
  await page.getByText('左打ち',{exact:true}).tap();
  await expect.poll(async ()=>(await kit()).side).toBe(1);
  expect((await kit()).determinant).toBeGreaterThan(0);
});
