import { expect, test } from '@playwright/test';
import { withoutWebGL } from './canvas-fallback';
import { Material } from '../src/components/game-center/shared/three-d/surface';
import { palette, type Role } from '../src/components/game-center/shared/three-d/uniform';

test.use({ hasTouch: true, viewport: {width: 390, height: 844}, actionTimeout: 8000 });

test('えんじの打者・走者はストライプと同じ紺のヘルメット、投手・野手はえんじの帽子',()=>{
  const color=(kit:'gray-red'|'classic-pinstripe',role:Role,m:Material)=>
    palette(kit,role).slice(m*4,m*4+4);
  for(const role of ['batter','runner'] as const) {
    const shell=color('gray-red',role,Material.Helmet);
    expect(shell).toEqual(color('classic-pinstripe',role,Material.Helmet));
    expect(shell[2]).toBeGreaterThan(shell[0]);
  }
  for(const role of ['pitcher','fielder'] as const) {
    const cap=color('gray-red',role,Material.Cap);
    expect(cap[0]).toBeGreaterThan(cap[2]);
  }
});

for (const [slug, subject] of [['homerun','打者'], ['pitching','投手'], ['catch','野手']] as const) {
  test(slug+' で八戸西の選手を拡大し、一時停止中にも着替えてそのまま再開できる', async ({page}) => {
    const issues: string[] = [];
    page.on('pageerror', e=>issues.push(e.message));
    await page.goto('/game/'+slug);
    const picker = page.getByRole('group', {name:'八戸西のユニフォーム', exact:true});
    const choice = (name:string) => picker.getByRole('radio', {name, exact:true});
    const button = (name:string) => page.getByRole('button', {name, exact:true});
    await expect(picker.getByText('八戸西のユニフォーム',{exact:true})).toBeInViewport();
    await picker.getByText('えんじ', {exact:true}).tap();
    await expect(choice('えんじ')).toBeChecked();
    await picker.getByRole('button', {name:/3D/}).tap();
    const preview = page.getByRole('dialog', {name:'八戸西のユニフォーム'});
    await expect(preview.getByRole('img', {name:new RegExp(subject+'のユニフォーム')})).toHaveAttribute('data-renderer','webgl2');
    await expect(button('えんじ')).toHaveAttribute('aria-pressed','true');
    await button('全身').tap();
    await button('右に回転').tap();
    await expect(preview.getByRole('img')).toHaveAccessibleName(/30度/);
    await button('ストライプ').tap();
    await button('閉じる').tap();
    await expect(choice('ストライプ')).toBeChecked();
    await page.getByRole('button',{name:/START GAME/i}).tap();
    await button('一時停止').tap();
    const scores = page.locator('.stats');
    const before = await scores.innerText();
    await expect(choice('ストライプ')).toBeChecked();
    await picker.getByText('えんじ',{exact:true}).tap();
    await expect(choice('えんじ')).toBeChecked();
    await expect(button('プレーを再開')).toBeInViewport({ratio:1});
    expect(await scores.innerText()).toBe(before);
    await button('プレーを再開').tap();
    await expect(picker).toHaveCount(0);
    await expect(button('一時停止')).toBeEnabled();
    await page.reload();
    await expect(choice('えんじ')).toBeChecked();
    expect(issues).toEqual([]);
  });

  test(slug+' の小画面と2D表示でも、ユニフォームを変更できる', async ({page}) => {
    await withoutWebGL(page);
    await page.setViewportSize({width:320,height:568});
    await page.goto('/game/'+slug);
    const home = page.getByRole('group',{name:'八戸西のユニフォーム',exact:true});
    await expect(home.getByText('八戸西のユニフォーム',{exact:true})).toBeVisible();
    await home.getByRole('button',{name:/3D/}).tap();
    const dialog = page.getByRole('dialog',{name:'八戸西のユニフォーム'});
    await expect(dialog.getByRole('status')).toContainText('2D');
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await home.getByText('えんじ',{exact:true}).tap();
    await expect(home.getByRole('radio',{name:'えんじ'})).toBeChecked();
    const start = page.getByRole('button',{name:/START GAME/i});
    await expect(start).toBeInViewport({ratio:.99});
    await start.tap();
    await page.getByRole('button',{name:'一時停止',exact:true}).tap();
    await home.getByRole('radio',{name:'えんじ'}).press('ArrowRight');
    await expect(home.getByRole('radio',{name:'ストライプ'})).toBeChecked();
    await page.getByRole('button',{name:'プレーを再開'}).tap();
    await expect(home).toHaveCount(0);
    expect(await page.evaluate(()=>localStorage.getItem('hachinishi.game.uniform.v1'))).toBe('classic-pinstripe');
  });
}
