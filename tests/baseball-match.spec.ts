import { expect, test, type Page } from '@playwright/test';

test.use({ viewport:{width:390,height:844},hasTouch:true });

const button=(page:Page,name:string|RegExp)=>page.getByRole('button',{name}).first();

async function mount(page:Page,mode='match',random=.01) {
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(r=>{ Math.random=()=>r; },random);
  await page.goto('/game/'+mode,{waitUntil:'domcontentloaded'});
  await expect(button(page,/試合開始|START GAME/)).toBeVisible();
  const epoch=Date.now();
  await page.clock.install({time:new Date(epoch)});
  await page.clock.pauseAt(new Date(epoch+2000));
  return errors;
}

async function move(page:Page,ms:number) {
  if(ms>40) await page.clock.fastForward(ms-32);
  await page.clock.runFor(Math.min(ms,32));
}

async function tap(page:Page,name:string|RegExp) {
  await button(page,name).tap({timeout:10000});
  await move(page,32);
}

async function fastball(page:Page,pause=false) {
  await tap(page,/ストレート/);
  await tap(page,'真ん中');
  await move(page,298);
  if (pause) {
    await tap(page,'一時停止');
    const value=await page.locator('.values strong').textContent();
    await move(page,6100);
    expect(await page.locator('.values strong').textContent()).toBe(value);
    await tap(page,'プレーを再開');
  }
  await tap(page,/STOP/);
  await move(page,457);
  await tap(page,/STOP/);
  await expect(page.locator('main.mound')).toHaveAttribute('data-state','throwing');
  // Present the release and the plate crossing as separate frames.
  await move(page,760);
  await move(page,525);
  await move(page,915);
}

async function homeRun(page:Page) {
  await tap(page,/試合開始|START GAME/);
  await tap(page,/強振/);
  await move(page,1478);
  await tap(page,/SWING/);
  await move(page,188);
  await expect(page.locator('main').first()).toHaveAttribute('data-state','flying');
  await move(page,4450);
  await expect(page.getByRole('status').first()).toContainText('ホームラン');
}

test('先攻で本塁打を放ち、3アウト交代、打球再生、投球、完封、試合終了まで操作できる',async({page})=>{
  test.setTimeout(100_000);
  const errors=await mount(page);
  await homeRun(page);
  await expect(page.locator('.versus')).toContainText('八戸西 1');
  await move(page,2700);
  for(let i=0;i<9;i++) {
    await tap(page,/SWING/);
    await move(page,270);
    await move(page,2110);
  }
  await expect(page.locator('main')).toHaveAttribute('data-scene','interval');
  await tap(page,/打球リプレイ/);
  const screen=page.getByRole('dialog');
  await expect(screen).toBeVisible();
  await tap(page,'一時停止');
  await tap(page,'0.5倍速');
  await tap(page,'全景');
  const slider=screen.getByRole('slider');
  await slider.press('End');
  await move(page,32);
  await expect(slider).toHaveValue('1');
  await expect(screen).toContainText('ホームラン');
  await tap(page,/閉じる/);
  await tap(page,/1回裏.*守備へ/);
  for(let i=0;i<9;i++){
    await fastball(page,i===0);
    await move(page,1300);
    if (i%3===2) await move(page,1700);
  }
  await expect(page.locator('main')).toHaveAttribute('data-scene','result');
  await expect(page.locator('.summary h2')).toHaveText('勝利');
  await expect(page.locator('.box')).toContainText('奪三振 3');
  await expect(page.locator('.history .event')).toHaveCount(7);
  const sheet=page.getByRole('table',{name:'打者別の成績'});
  await expect(sheet.locator('tbody tr')).toHaveCount(9);
  await expect(sheet.locator('tbody tr').first().locator('td')).toHaveText(['1','1','1','1','0','0']);
  await tap(page,'港クラブ');
  await expect(sheet.locator('tbody tr').first().locator('td')).toHaveText(['1','0','0','0','0','1']);
  await tap(page,/同じ設定でもう一度/);
  await expect(button(page,/SWING/)).toBeEnabled();
  expect(errors).toEqual([]);
});

test('後攻で打ち返されたフライの輪に走り、守備のアウトを次の投球と再開に引き継ぐ',async({page})=>{
  const errors=await mount(page,'match',.55);
  await tap(page,/後攻/);
  await tap(page,/試合開始/);
  await fastball(page);
  await move(page,300);
  const field=page.locator('app-catch-fly canvas');
  await expect(field).toBeVisible();
  await page.clock.runFor(550);
  // Locate the visible target in the rendered outfield. Do not read or move the player model.
  const pos=await field.evaluate((node:HTMLCanvasElement)=>{
    const c=node.getContext('2d')!, w=node.width,h=node.height;
    const pixels=c.getImageData(0,0,w,h).data;
    let n=0,x=0,y=0;
    for(let j=Math.floor(h*.46);j<h;j+=2)for(let i=0;i<w;i+=2) {
      const k=(j*w+i)*4;
      if(pixels[k]>240 && pixels[k+1]>205 && pixels[k+2]<118){n++;x+=i;y+=j;}
    }
    return {count:n,x:x/n*node.clientWidth/w,y:y/n*node.clientHeight/h};
  });
  expect(pos.count).toBeGreaterThan(15);
  await field.tap({position:{x:pos.x,y:pos.y}});
  await move(page,32);
  await tap(page,'一時停止');
  await move(page,4000);
  await tap(page,'プレーを再開');
  await page.clock.runFor(3550);
  await expect(page.getByRole('status')).toContainText('キャッチ');
  await page.clock.runFor(1800);
  await expect(page.locator('main.mound .stats')).toContainText('アウト1');
  // Let Angular's lazy router bootstrap in real time after navigation.
  await page.clock.resume();
  await page.reload({waitUntil:'domcontentloaded'});
  await button(page,/試合を再開/).tap();
  await expect(page.locator('main.mound .stats')).toContainText('アウト1');
  await expect(page.locator('main.mound .batter-name')).toContainText('2番');
  expect(errors).toEqual([]);
});

test('打順を編成し、先頭の背番号と長打力、次の打順を再開後にも反映する',async({page})=>{
  const errors=await mount(page);
  await tap(page,'打順を変更');
  await tap(page,/^1番/);
  await tap(page,/^4番/);
  await expect(button(page,/^1番/)).toContainText('一塁手');
  await tap(page,'この打順で決定');
  await homeRun(page);
  await expect(page.locator('.batter-row')).toContainText('#3 一塁手');
  await expect(page.locator('.batter-row')).toContainText('長打 95');
  await page.clock.resume();
  await page.reload({waitUntil:'domcontentloaded'});
  await button(page,'打順を確認').tap();
  await expect(button(page,/^1番/)).toContainText('一塁手');
  await button(page,'初期の打順').tap();
  await expect(button(page,/^1番/)).toContainText('中堅手');
  await button(page,'キャンセル').tap();
  await button(page,/試合を再開/).tap();
  await expect(page.locator('main .batter-row')).toContainText('#4 二塁手');
  await button(page,'一時停止').tap();
  await button(page,/打球リプレイ/).tap();
  await button(page,'インパクト').tap();
  const replay=page.getByRole('dialog');
  await expect(replay).toContainText('ホームラン');
  await expect(replay).toContainText('ストレート');
  await button(page,/閉じる/).tap();
  await expect(page.locator('.versus')).toContainText('八戸西 1');
  expect(errors).toEqual([]);
});

test('処理が止まったフレームでも手動外野守備を二重に確定しない',async({page})=>{
  const errors=await mount(page,'match',.55);
  await tap(page,/後攻/);
  await tap(page,/試合開始/);
  await fastball(page);
  await move(page,5600);
  await expect(page.locator('app-catch-fly canvas')).toBeVisible();
  await expect(page.locator('.versus')).toContainText('港クラブ 0');
  await page.clock.resume();
  await page.reload({waitUntil:'domcontentloaded'});
  await button(page,/試合を再開/).tap();
  await expect(page.locator('main.mound .stats')).toContainText('アウト0');
  await expect(page.locator('main.mound .batter-name')).toContainText('1番');
  expect(errors).toEqual([]);
});

test('学校グラウンド・音量設定は3種目と試合で共通。小型画面で投球できる',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  const errors=await mount(page,'homerun');
  await tap(page,'甲子園');
  await expect(page.locator('main').first()).not.toHaveClass(/school/);
  await tap(page,'学校グラウンド');
  await tap(page,'音 ON');
  await expect(page.locator('main').first()).toHaveClass(/school/);
  await page.clock.resume();
  for (const mode of ['catch','match','pitching']) {
    // The backstop is shared across renderers. The catcher atlas is only used by the canvas fallback.
    const backdrop=mode==='pitching'?page.waitForResponse(r=>r.url().endsWith('/pitch-backstop.webp')):null;
    await page.goto('/game/'+mode,{waitUntil:'domcontentloaded'});
    // A previous 3D view can already have fetched this venue in the same browser.
    if (backdrop) expect([200,304]).toContain((await backdrop).status());
    await expect(page.locator('main').first()).toHaveClass(/school/);
    await expect(button(page,'音 OFF')).toHaveAttribute('aria-pressed','false');
    await expect(button(page,/試合開始|START GAME/)).toBeInViewport({ratio:.99});
  }
  await button(page,/START GAME/).tap();
  await expect(button(page,/シュート/)).toBeInViewport({ratio:.99});
  await button(page,/スライダー/).tap();
  await button(page,/右高め/).tap();
  await expect(button(page,/STOP/)).toBeInViewport({ratio:.99});
  await button(page,/STOP/).tap();
  await expect(button(page,/STOP/)).toBeInViewport({ratio:.99});
  expect(errors).toEqual([]);
});

test('狙い打ちは離した瞬間に一度だけ振り、結果ボタンで次へ進む。中断した指は持ち越さない',async({page})=>{
  const errors=await mount(page,'homerun');
  await tap(page,/START GAME/);
  const aim=button(page,/狙い打ち/);
  const rect=(await aim.boundingBox())!;
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x-16,y-21);
  await move(page,900);
  await expect(aim).toContainText('離すと振る');
  await page.keyboard.press('Escape');
  await move(page,330);
  await page.mouse.up();
  await tap(page,'プレーを再開');
  await expect(button(page,/SWING/)).toBeEnabled();
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+16,y-9);
  await move(page,578);
  await page.mouse.move(x,y);
  await page.mouse.up();
  await move(page,244);
  await expect(page.locator('main').first()).toHaveAttribute('data-state','flying');
  await move(page,4290);
  await expect(page.getByRole('status').first()).toContainText('ホームラン');
  await tap(page,/次の打席へ/);
  await expect(page.locator('.scorebook [data-outcome]')).toHaveCount(1);
  await expect(page.locator('.stats .num').first()).toContainText('2');
  await expect(button(page,/SWING/)).toBeEnabled();
  expect(errors).toEqual([]);
});

test('打撃の一時停止中にインパクトと前後1コマを確認しても試合時刻が進まない',async({page})=>{
  const errors=await mount(page);
  await homeRun(page);
  await tap(page,'一時停止');
  await tap(page,/打球リプレイ/);
  const dialog=page.getByRole('dialog');
  await tap(page,'インパクト');
  await expect(dialog).toContainText('ストレート');
  const slider=dialog.getByRole('slider');
  const impact=Number(await slider.inputValue());
  expect(impact).toBeGreaterThan(.15);
  expect(impact).toBeLessThan(.4);
  const frame=dialog.locator('canvas');
  if(await frame.getAttribute('data-renderer')==='webgl2'){
    const camera=dialog.getByRole('group',{name:'投打のカメラ'});
    const render=()=>frame.evaluate((canvas:HTMLCanvasElement)=>{
      const ctx=canvas.getContext('2d')!;
      const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
      let hash=0;
      for(let i=0;i<data.length;i+=396)hash=Math.imul(31,hash)+data[i];
      return hash;
    });
    const images=new Set<number>();
    for(const name of ['試合視点','投手側面','打者側面']){
      await tap(page,name);
      await expect(camera.getByRole('button',{name})).toHaveAttribute('aria-pressed','true');
      expect(Number(await slider.inputValue())).toBeCloseTo(impact,3);
      images.add(await render());
    }
    expect(images.size).toBe(3);
    await tap(page,'投手側面');
    await tap(page,'リリース');
    const release=Number(await slider.inputValue());
    expect(release).toBeGreaterThan(0);
    expect(release).toBeLessThan(impact);
    const neutral=await render();
    const area=(await frame.boundingBox())!;
    const x=area.x+area.width/2,y=area.y+area.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+area.width*.27,y,{steps:6});
    await page.mouse.up();
    await move(page,32);
    expect(await render()).not.toBe(neutral);
    await expect(frame).toHaveAttribute('aria-label',/現在-4[34-6]度/);
    expect(Number(await slider.inputValue())).toBeCloseTo(release,3);
    await frame.press('Home');
    await move(page,32);
    expect(await render()).toBe(neutral);
    await frame.press('ArrowRight');
    await move(page,32);
    await expect(frame).toHaveAttribute('aria-label',/現在10度/);
    for(let i=0;i<10;i++)await frame.press('ArrowRight');
    await frame.press('ArrowUp');
    await move(page,32);
    await expect(frame).toHaveAttribute('aria-label',/現在110度、上から10度/);
    const high=await render();
    await frame.press('ArrowDown');
    await move(page,32);
    expect(await render()).not.toBe(high);
    expect(Number(await slider.inputValue())).toBeCloseTo(release,3);
    await tap(page,'打者側面');
    await expect(frame).toHaveAttribute('aria-label',/現在0度/);
    expect(Number(await slider.inputValue())).toBeCloseTo(release,3);
    await tap(page,'インパクト');
  }
  await tap(page,/1コマ ▶/);
  expect(Number(await slider.inputValue())).toBeGreaterThan(impact);
  await tap(page,/◀ 1コマ/);
  expect(Number(await slider.inputValue())).toBeCloseTo(impact,3);
  await tap(page,/^再生$/);
  await move(page,2200);
  await page.keyboard.press('Escape');
  await move(page,3500);
  await expect(dialog).not.toBeVisible();
  await expect(button(page,'プレーを再開')).toBeVisible();
  await tap(page,'プレーを再開');
  await expect(page.getByRole('status').first()).toContainText('ホームラン');
  await tap(page,/次の打席へ/);
  await expect(page.locator('.stats strong').first()).toHaveText('2番');
  expect(errors).toEqual([]);
});

test('横画面で投球側のリプレイを開き、ボールの位置と三振以外の判定を見直せる',async({page})=>{
  await page.setViewportSize({width:844,height:390});
  const errors=await mount(page,'match',.55);
  await tap(page,/後攻/);
  await tap(page,/おまかせ/);
  await tap(page,/試合開始/);
  await fastball(page);
  // At low frame rates the first display of the catch can come a frame
  // after the scheduled time. Pause only after the umpire has ruled.
  for(let i=0;i<16 && await page.locator('main.mound .call').count()===0;i++) await move(page,240);
  await expect(page.locator('main.mound .call')).toContainText('センターライナー');
  await tap(page,'一時停止');
  await tap(page,/打球リプレイ/);
  await tap(page,'インパクト');
  const dialog=page.getByRole('dialog');
  await expect(dialog).toContainText('138 km/h');
  const bounds=(await dialog.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y+bounds.height).toBeLessThanOrEqual(390);
  await page.setViewportSize({width:568,height:320});
  await expect.poll(()=>dialog.evaluate(d=>d.scrollWidth-d.clientWidth)).toBeLessThanOrEqual(1);
  const controls=dialog.locator('.precision button');
  expect(await controls.evaluateAll(items=>items.every(item=>item.scrollWidth<=item.clientWidth+1))).toBe(true);
  await tap(page,'全景');
  await expect(dialog.locator('.stamp')).toHaveCount(0);
  await tap(page,/閉じる/);
  await tap(page,'プレーを再開');
  await expect(page.locator('main.mound .stats')).toContainText('アウト1');
  expect(errors).toEqual([]);
});

test('初回の描画が止まっても初球を見てから振れる。画像の読込失敗時も打撃を続ける',async({page})=>{
  await page.route('**/assets/images/game/koshien-outfield.webp',route=>route.abort());
  await page.route('**/assets/images/game/ballpark-skyline.webp',route=>route.abort());
  await page.route('**/assets/images/game/school-wings.webp',route=>route.abort());
  await page.route('**/assets/images/game/diamond-*.webp',route=>route.abort());
  const errors=await mount(page);
  await button(page,/試合開始/).tap();
  // Simulate a cold graphics pipeline that misses the entire first pitch.
  await page.clock.fastForward(2400);
  await page.clock.runFor(80);
  await expect(page.locator('main').first()).toHaveAttribute('data-state','windup');
  await expect(page.locator('.history li')).toHaveCount(0);
  await move(page,1300);
  await expect(page.locator('main').first()).toHaveAttribute('data-state','pitching');
  await move(page,145);
  await tap(page,/SWING/);
  await move(page,240);
  await expect(page.locator('main').first()).toHaveAttribute('data-state','flying');
  await expect(page.locator('.history li')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('投球の途中で一度描画が止まっても、打席では球を見てから振れる',async({page})=>{
  const errors=await mount(page,'homerun');
  await tap(page,/START GAME/);
  await page.clock.runFor(1260);
  const game=page.locator('main').first();
  await expect(game).toHaveAttribute('data-state','pitching');
  await page.clock.fastForward(550);
  await expect(game).toHaveAttribute('data-state','pitching');
  await expect(game.locator('.history li')).toHaveCount(0);
  await page.clock.runFor(205);
  await tap(page,/SWING/);
  await page.clock.runFor(190);
  await expect(game).toHaveAttribute('data-state','flying');
  await expect(game.locator('.history li')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('投手側も離球後の処理落ちで本塁通過と判定を飛ばさない',async({page})=>{
  const errors=await mount(page,'pitching');
  await tap(page,/START GAME/);
  await tap(page,/ストレート/);
  await tap(page,'真ん中');
  await move(page,298);
  await tap(page,/STOP/);
  await move(page,457);
  await tap(page,/STOP/);
  await page.clock.runFor(854);
  await page.clock.fastForward(460);
  const game=page.locator('main.mound');
  await expect(game).toHaveAttribute('data-state','throwing');
  await expect(game.locator('.log li')).toHaveCount(0);
  await page.clock.runFor(425);
  await expect(game).toHaveAttribute('data-state','result');
  await expect(game.locator('.log li')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('投手のリリース直前で描画が止まっても、ボールが本塁へ飛ぶ時間を確保する',async({page})=>{
  const errors=await mount(page);
  await tap(page,/後攻/);
  await tap(page,/試合開始/);
  await tap(page,/ストレート/);
  await tap(page,'真ん中');
  await move(page,298);
  await tap(page,/STOP/);
  await move(page,457);
  await tap(page,/STOP/);
  await page.clock.fastForward(2400);
  await page.clock.runFor(70);
  const pitch=page.locator('main.mound');
  await expect(pitch).toHaveAttribute('data-state','throwing');
  await expect(pitch.locator('.log li')).toHaveCount(0);
  await move(page,520);
  await expect(pitch).toHaveAttribute('data-state','result');
  await expect(pitch.locator('.log li')).toHaveCount(1);
  expect(errors).toEqual([]);
});
