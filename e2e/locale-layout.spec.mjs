import { test, expect } from '@playwright/test';
import { newGame, sandboxRules } from '../packages/game-core/dist/index.js';
import { arena, catalog, run } from '../packages/game-core/tests/helpers.mjs';
import deck from '../src/data/strawberryStableDeck.json' with { type: 'json' };

test.use({ reducedMotion: 'reduce' });

function seedMatch(page, game) {
  return page.addInitScript(game => {
    localStorage.setItem('pplale-install-dismissed-v1', String(Date.now()));
    localStorage.setItem('pplale-game-session-v2', JSON.stringify({ game, mode: 'hotseat', level: 'easy' }));
  }, game);
}

async function boxes(elements, count) {
  await expect(elements).toHaveCount(count);
  return elements.evaluateAll(async nodes => {
    await document.fonts.ready;
    return nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height];
    });
  });
}

function expectSameLayout(japanese, english) {
  for (const [index, box] of japanese.entries()) {
    for (const [coordinate, value] of box.entries()) {
      expect(Math.abs(value - english[index][coordinate])).toBeLessThanOrEqual(1);
    }
  }
}

async function expectLabelsToFit(tabs) {
  const labels = tabs.locator('button > span');
  await expect(labels).toHaveCount(await tabs.getByRole('tab').count());
  const overflows = await labels.evaluateAll(labels =>
    labels.map(label => label.scrollWidth - label.clientWidth));
  expect(Math.max(...overflows)).toBeLessThanOrEqual(1);
}

async function openInLanguage(page, baseURL, locale, path, labels) {
  await page.context().addCookies([{ name: 'pplale-locale', value: locale, url: baseURL }]);
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  return labels[locale];
}

test('the launchpad and gallery tabs keep their positions in English', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 844, height: 390 });
  await seedMatch(page, arena());
  const layouts = [];
  for (const locale of ['ja', 'en']) {
    const [compactName, expandName, railName, cardsName, galleryName] = await openInLanguage(page, baseURL, locale, '/game/play/', {
      ja: ['ランチパッドのタブ', 'ゲームメニューを拡大', 'ゲームの画面', 'カード', 'カードの種類'],
      en: ['Launchpad tabs', 'Expand game menu', 'Game screens', 'Cards', 'Card type'],
    });
    await expect(page.locator('[data-table]')).toBeVisible({ timeout: 20000 });
    await page.keyboard.press('Escape');
    const compact = page.getByRole('tablist', { name: compactName });
    const compactTabs = await boxes(compact.getByRole('tab'), 5);
    await expect(compact.getByRole('tab', { name: locale === 'en' ? 'Alerts' : '通知', exact: true })).toBeVisible();
    await expectLabelsToFit(compact);

    await page.getByRole('button', { name: expandName }).click();
    const rail = page.getByRole('tablist', { name: railName });
    await rail.getByRole('tab', { name: cardsName, exact: true }).click();
    await page.getByRole('tabpanel').locator('a[href="/game/cards/zukan/"]').click();
    const gallery = page.getByRole('tablist', { name: galleryName });
    layouts.push([...compactTabs, ...await boxes(rail.getByRole('tab'), 7), ...await boxes(gallery.getByRole('tab'), 4)]);
    await expectLabelsToFit(rail);
    await expectLabelsToFit(gallery);
  }
  expectSameLayout(...layouts);
});

test('puzzle titles and turn-order labels stay within the same layout in English', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  let game = newGame([deck, deck], catalog, sandboxRules, 7);
  while (game.phase === 'dice') {
    game = run(game, { type: 'roll', actor: 0 });
    if (game.phase === 'dice') game = run(game, { type: 'roll', actor: 1 });
  }
  await seedMatch(page, game);
  const layouts = [];
  for (const locale of ['ja', 'en']) {
    const title = await openInLanguage(page, baseURL, locale, '/game/puzzles/', {
      ja: '入門①召喚酔い / 突撃 / 防衛', en: 'Basics 1: Summoning sickness / Charge / Defense',
    });
    await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
    const puzzles = page.getByRole('tabpanel').locator('a[href*="/game/puzzle/"]');
    const firstPuzzles = await boxes(puzzles, 5);
    const order = await openInLanguage(page, baseURL, locale, '/game/play/', {
      ja: '先攻 / 後攻', en: 'First / Second',
    });
    await expect(page.locator('[data-table]')).toBeVisible({ timeout: 20000 });
    const radios = page.getByRole('radiogroup', { name: order }).getByRole('radio');
    const plates = await boxes(radios, 2);
    for (const radio of await radios.all()) {
      const fits = await radio.evaluate(plate => {
        const outer = plate.getBoundingClientRect();
        const label = plate.querySelector('strong').getBoundingClientRect();
        return label.left >= outer.left && label.right <= outer.right && label.top >= outer.top && label.bottom <= outer.bottom;
      });
      expect(fits).toBe(true);
    }
    layouts.push([...firstPuzzles, ...plates]);
  }
  expectSameLayout(...layouts);
});

test('volume labels leave the sliders and track selector in the same columns', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedMatch(page, arena());
  const layouts = [];
  for (const locale of ['ja', 'en']) {
    const volume = await openInLanguage(page, baseURL, locale, '/game/play/', { ja: '音量', en: 'Volume' });
    await expect(page.locator('[data-table]')).toBeVisible({ timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: volume, exact: true }).press('Enter');
    const dialog = page.getByRole('tabpanel');
    await expect(dialog.getByRole('slider')).toHaveCount(3);
    await expect(dialog.getByRole('combobox')).toBeVisible();
    const rows = dialog.locator('section').filter({ has: page.getByRole('heading', { level: 3 }) });
    layouts.push(await boxes(rows.locator('input, select'), 4));
    const overlapping = await rows.evaluateAll(elements => elements.some(row => {
      const label = row.querySelector('h3');
      return label.scrollWidth > label.clientWidth + 1 || label.offsetLeft + label.offsetWidth > row.querySelector('input, select').offsetLeft;
    }));
    expect(overlapping).toBe(false);
  }
  expectSameLayout(...layouts);
});

test('the launch screen pairs localized card art and copy in the same frame', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.addInitScript(() => { Math.random = () => 0; });
  // Keep the launch screen open while checking both locales.
  await page.route('**/rooms', () => {});
  const layouts = [];
  for (const locale of ['ja', 'en']) {
    const name = await openInLanguage(page, baseURL, locale, '/game/', { ja: 'かがり', en: 'Kagari' });
    const heading = page.getByRole('heading', { name, exact: true });
    await expect(heading).toBeVisible({ timeout: 20000 });
    const feature = page.locator('[data-shown]').filter({ has: heading });
    const picture = feature.locator('img');
    const source = await picture.evaluate(async image => {
      await image.decode();
      const url = new URL(image.currentSrc);
      return url.searchParams.get('url') ?? decodeURIComponent(url.pathname);
    });
    expect(source).toBe(locale === 'en' ? '/images/en/yojo/y_0.webp' : '/images/yojo/111イチゴかがり.webp');
    layouts.push(await boxes(feature.locator('img, [data-appearance="panel"]'), 2));
  }
  expectSameLayout(...layouts);

  const picture = page.locator('[data-shown]').filter({ has: page.getByRole('heading', { name: 'Kagari' }) }).locator('img');
  const landscape = await picture.boundingBox();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('[data-game-stage]')).toHaveAttribute('data-rotated', 'true');
  const portrait = await picture.boundingBox();
  expectSameLayout([[landscape.width, landscape.height]], [[portrait.height, portrait.width]]);

  const copy = page.getByRole('region', { name: 'Kagari' });
  await copy.locator('p').evaluate(text => { text.textContent = text.textContent.repeat(8); });
  await expect.poll(() => copy.evaluate(region => region.scrollHeight - region.clientHeight)).toBeGreaterThan(0);
  await copy.focus();
  await expect(copy).toBeFocused();
  await page.keyboard.press('PageDown');
  await expect.poll(() => copy.evaluate(region => region.scrollTop)).toBeGreaterThan(0);
});
