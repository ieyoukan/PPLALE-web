import { test, expect } from '@playwright/test';
import { arena, field, run } from '../packages/game-core/tests/helpers.mjs';

const base = process.env.PPLALE_GAME_TEST_URL ?? 'http://localhost:3000/game/';
test.setTimeout(60_000);

async function open(page, game, muted = false) {
  await page.addInitScript(({ game, muted }) => {
    localStorage.setItem('pplale-game-session-v2', JSON.stringify({ game, mode: 'hotseat', levels: ['normal', 'normal'] }));
    localStorage.setItem('pplale-bgm-volume-v1', '0');
    localStorage.setItem('pplale-voice-volume-v1', muted ? '0' : '0.7');

    // Record starts of real decoded voice buffers. Preloading alone is not playback.
    window.decoded = [];
    window.spoken = [];
    const files = new WeakMap();
    const bytes = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () {
      const data = await bytes.call(this);
      if (this.url.includes('/audio/voice/')) files.set(data, this.url.split('/audio/voice/')[1]);
      return data;
    };
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = async function (data, ...rest) {
      const buffer = await decode.call(this, data, ...rest);
      if (files.has(data)) {
        files.set(buffer, files.get(data));
        window.decoded.push(files.get(data));
      }
      return buffer;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (files.has(this.buffer)) window.spoken.push(files.get(this.buffer));
      return start.apply(this, args);
    };
  }, { game, muted });
  await page.goto(new URL('play/', base).href);
  await expect(page.locator('[data-table]')).toBeVisible({ timeout: 45_000 });
  await page.mouse.click(3, 3);
}

const played = page => page.evaluate(() => window.spoken);
const ready = (page, file) => expect.poll(() => page.evaluate(() => window.decoded)).toContain(file);
const mark = (page, name) => page.locator(`[data-skill-mark="${name}"]`);
async function activate(page, name) {
  await page.locator('[data-playable-side="0"]').click();
  await page.getByRole('button', { name }).first().click();
}

test('強欲なｸﾏは2枚続けて引いても台詞は一度、足跡は2回', async ({ page }) => {
  await open(page, arena({ me: { playable: 'p_5' } }));
  await ready(page, 'lente/greedy.flac');
  await activate(page, /強欲なｸﾏ/);
  const deck = page.locator('[data-deck="0-yojo"]');
  await deck.click();
  await expect(mark(page, 'paw')).toHaveCount(1);
  await deck.click();
  await expect(mark(page, 'paw')).toHaveCount(2);
  expect(await played(page)).toEqual(['lente/greedy.flac']);
});

test('うち来ない？はお菓子のドローを挟んでも対象に肉球、移動先にクマ', async ({ page }) => {
  const game = arena({ me: { playable: 'p_5', points: 7 }, foe: { field: ['y_9'] } });
  await open(page, game);
  await ready(page, 'lente/invite.flac');
  await activate(page, /うち来ない/);
  await page.locator('[data-deck="0-sweet"]').click();
  await expect(page.getByText('対象の幼女を選んでください')).toBeVisible();
  await expect(page.locator('[data-draw-flight]')).toHaveCount(0);
  await page.locator(`[data-unit="${field(game, 1)[0]}"]`).click();
  await expect(mark(page, 'paw')).toHaveCount(1);
  await expect(mark(page, 'bear')).toHaveCount(1);
  expect(await played(page)).toEqual(['lente/invite.flac']);
});

for (const use of [false, true]) {
  test(`ちょりの回避を${use ? '使う時だけ発声する' : '断ると声もサイコロの印も出ない'}`, async ({ page }) => {
    const g = arena({ me: { field: ['y_20'] }, foe: { playable: 'p_8', field: ['y_23'] } });
    const target = field(g, 1)[0];
    g.cards[target].keywords.push('evade');
    g.cards[target].evasion = 6;
    await open(page, run(g, { type: 'attack', actor: 0, uid: field(g)[0], target }));
    await ready(page, 'chori/evade.flac');
    expect(await played(page)).toEqual([]);
    const answer = page.getByRole('button', { name: use ? /きんきゅーかいひー/ : /使わない/ });
    await answer.first().click();
    await expect(answer).toHaveCount(0);
    await expect(mark(page, 'wing')).toHaveCount(use ? 1 : 0);
    expect(await played(page)).toEqual(use ? ['chori/evade.flac'] : []);
  });
}

test('ボイス消音中は先読みも再生もせず、実際に防衛を得たカードに盾が付く', async ({ page }) => {
  const requests = [];
  page.on('request', req => { if (req.url().includes('/audio/voice/')) requests.push(req.url()); });
  const game = arena({ me: { playable: 'p_3', points: 8, field: ['y_9'] } });
  await open(page, game, true);
  await activate(page, /お菓子買ってきたよ/);
  const shield = mark(page, 'shield');
  await expect(shield).toHaveCount(1);
  const card = await page.locator(`[data-unit="${field(game)[0]}"]`).boundingBox();
  expect(Math.abs((await shield.boundingBox()).x - card.x - card.width / 2)).toBeLessThan(1);
  expect(requests).toEqual([]);
  expect(await played(page)).toEqual([]);
});
