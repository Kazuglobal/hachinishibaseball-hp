import { expect, test, type Page } from '@playwright/test';
import { SET_MS, WINDUP_MS } from '../src/components/game-center/games/strike-pitching/pitch-model';

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

type Cue = { name: string; time: number; peak: number };
declare global {
  interface Window {
    pitchProbe: { bgm?: HTMLMediaElement; attempts: number; cues: Cue[]; context?: BaseAudioContext };
  }
}

async function openPitching(page: Page, blockFirstPlay = false) {
  await page.addInitScript(block => {
    // Observe the real MP3 decode, source start time and audio samples. Never stub a successful play.
    const probe = window.pitchProbe = { attempts: 0, cues: [] } as Window['pitchProbe'];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.endsWith('/sounds/background-music.mp3')) {
        probe.bgm = this;
        if (++probe.attempts === 1 && block) {
          return Promise.reject(new DOMException('test: autoplay blocked', 'NotAllowedError'));
        }
      }
      return play.call(this);
    };
    const files = new WeakMap<ArrayBuffer | AudioBuffer, string>();
    const read = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () {
      const data = await read.call(this);
      files.set(data, this.url.split('/').pop()!);
      return data;
    };
    const decode = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = async function (data, ...args) {
      const buffer = await decode.call(this, data, ...args);
      files.set(buffer, files.get(data) ?? 'unknown');
      return buffer;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      probe.context = this.context;
      const meter = this.context.createAnalyser();
      meter.fftSize = 8192;
      this.connect(meter);
      const cue: Cue = { name: files.get(this.buffer!) ?? 'local', time: performance.now(), peak: 0 };
      probe.cues.push(cue);
      this.addEventListener('ended', () => {
        const samples = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(samples);
        for (const sample of samples) cue.peak = Math.max(cue.peak, Math.abs(sample));
        meter.disconnect();
      });
      start.apply(this, args);
    };
  }, blockFirstPlay);
  await page.goto('/game/pitching', { waitUntil: 'domcontentloaded' });
  const main = page.locator('main.mound');
  await expect(main).toHaveAttribute('data-state', 'ready', {timeout: 20000});
  const button = (name: RegExp) => main.getByRole('button', { name });
  return { main, button,
    async pitch(swing = false) {
      await button(/ストレート/).tap();
      await main.locator('canvas').tap();
      await button(/STOP/).tap();
      await expect(main).toHaveAttribute('data-state', 'control');
      const stop = await button(/STOP/).boundingBox();
      await page.waitForTimeout(SET_MS);
      // The batter is the only random part of this pitch. Stop both meters with touch events.
      await page.evaluate(swing => { Math.random = () => swing ? .01 : .99; }, swing);
      await page.waitForFunction(() => Number(document.querySelector('.values strong')?.textContent) >= 42);
      const at = await page.evaluate(() => performance.now());
      await page.touchscreen.tap(stop!.x + stop!.width / 2, stop!.y + stop!.height / 2);
      await expect(main).toHaveAttribute('data-state', 'throwing');
      await expect(main).toHaveAttribute('data-state', 'result');
      await expect(main.locator('.log li').first()).toContainText(swing ? '空振り' : '見逃しストライク');
      return at;
    },
  };
}

test('初回の音ONで、リリース・ミット・好投音が実際に鳴り、消音と再開が効く', async ({page}) => {
  const { main, button, pitch } = await openPitching(page);
  await expect(button(/音 ON/)).toBeVisible();
  expect(await page.evaluate(() => window.pitchProbe.attempts)).toBe(0);
  await button(/START GAME/).tap();
  await page.waitForFunction(() => (window.pitchProbe.bgm?.currentTime ?? 0) > 0);
  const at = await pitch();
  const cues = () => page.evaluate(() => window.pitchProbe.cues);
  await expect.poll(async () => (await cues()).map(cue => cue.name)).toEqual(['pitch.mp3', 'catch.mp3', 'perfect.mp3']);
  await expect.poll(async () => (await cues()).every(cue => cue.peak > .0001)).toBe(true);
  const [release, mitt] = await cues();
  expect(release.time - at).toBeGreaterThan(WINDUP_MS - 50);
  expect(mitt.time - release.time).toBeGreaterThan(200);
  await button(/音 ON/).tap();
  expect(await page.evaluate(() => window.pitchProbe.bgm!.paused)).toBe(true);
  await pitch();
  expect(await cues()).toHaveLength(3);
  await button(/音 OFF/).tap();
  await page.waitForFunction(() => window.pitchProbe.bgm?.paused === false);
  await pitch(true);
  await expect.poll(async () => (await cues()).slice(3, 6).map(c => c.name))
    .toEqual(['pitch.mp3', 'bat-swing.mp3', 'catch.mp3']);
  await main.getByRole('link', {name:'ゲーム選択に戻る'}).tap();
  await page.waitForFunction(() => window.pitchProbe.bgm?.paused && window.pitchProbe.context?.state === 'closed');
});

test('BGMの初回拒否後は次の操作で再試行し、音源未取得でも代替音が鳴る', async ({page}) => {
  await page.route('**/sounds/*.mp3', route => route.request().url().endsWith('/background-music.mp3')
    ? route.continue() : route.fulfill({status:404,body:''}));
  const { button, pitch } = await openPitching(page, true);
  await button(/START GAME/).tap();
  await pitch();
  await page.waitForFunction(() => (window.pitchProbe.bgm?.currentTime ?? 0) > 0);
  expect(await page.evaluate(() => window.pitchProbe.attempts)).toBe(2);
  await expect.poll(() => page.evaluate(() => window.pitchProbe.cues.filter(c => c.name === 'local' && c.peak > 0).length))
    .toBeGreaterThanOrEqual(2);
});
