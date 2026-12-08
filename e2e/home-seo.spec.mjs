import { test, expect } from '@playwright/test';

for (const width of [390, 1280]) {
  test.describe(`home without JavaScript ${width}px`, () => {
    test.use({ javaScriptEnabled: false, viewport: { width, height: 900 } });

    test('exposes the brand, introduction and navigation in the initial HTML', async ({ page }, info) => {
      await page.goto('/');
      await expect(page).toHaveTitle('ぷぷりえーる | お菓子争奪戦争・VRChatのカードゲーム');
      await expect(page.locator('main')).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('お菓子争奪戦争ぷぷりえーる');
      await expect(page.getByRole('heading', { name: 'ゲームについて' })).toBeVisible();
      await expect(page.getByText('「お菓子争奪戦争ぷぷりえーる」は、', { exact: false })).toBeVisible();
      await expect(page.locator('a[href="/intro-movie/"]')).toHaveCount(0);
      for (const href of ['/about', '/game', '/deck/2pick', '/community', '/deck-view']) {
        await expect(page.locator(`a[href="${href}/"]`).first()).toBeVisible();
      }
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://pplale.vercel.app/');
      await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'ぷぷりえーる');
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /ルール・大会情報.*CPU対戦.*2Pick/);
      const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
      const website = schema['@graph'].find(node => node['@type'] === 'WebSite');
      expect(website.name).toBe('ぷぷりえーる');
      expect(website.url).toBe('https://pplale.vercel.app/');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath('home.png'), fullPage: true });
    });
  });
}

test('hydrates the home page and draws cards without hydration errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: '山札からカードをピックアップする' }).click();
  const cards = page.getByRole('list', { name: 'ピックアップしたカード' }).getByRole('listitem');
  await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(3);
  expect(await cards.count()).toBeLessThanOrEqual(4);
  await page.getByRole('button', { name: '山札からカードをもう一度引く' }).click();
  await expect(cards.first()).toBeVisible();
  expect(errors.filter(error => /hydration|didn't match|does not match/i.test(error))).toEqual([]);
});

test('plays the intro movie when a browser extension tags video elements', async ({ page }) => {
  const hydrationErrors = [];
  const recordError = message => {
    if (/hydrat|didn't match|does not match/i.test(message)) hydrationErrors.push(message);
  };
  page.on('pageerror', error => recordError(error.message));
  page.on('console', message => { if (message.type() === 'error') recordError(message.text()); });
  await page.addInitScript(() => {
    new MutationObserver(() => {
      for (const video of document.querySelectorAll('video:not([data-video])')) video.dataset.video = '0';
    }).observe(document, { childList: true, subtree: true });
  });

  await page.goto('/');
  await page.getByRole('button', { name: '音を出す' }).scrollIntoViewIfNeeded();
  const video = page.locator('video[aria-label="紹介ムービー"]');
  await expect(video).toHaveAttribute('data-video', '0');
  await expect(video).toHaveJSProperty('muted', true);
  await expect(video).toHaveJSProperty('volume', 0.35);
  await expect.poll(() => video.evaluate(element => element.currentTime)).toBeGreaterThan(0);
  await page.getByRole('button', { name: '音を出す' }).click();
  await expect(video).toHaveJSProperty('muted', false);
  expect(hydrationErrors).toEqual([]);
});

test('sitemap includes the public pages and links the video to its watch page', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.ok()).toBe(true);
  const xml = await response.text();
  for (const path of ['', 'about/', 'game/', 'build/', 'deck/2pick/', 'community/']) {
    expect(xml).toContain(`<loc>https://pplale.vercel.app/${path}</loc>`);
  }
  expect(xml).toContain('xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"');
  const videoEntries = xml.split('<url>').filter(entry => entry.includes('<video:video>'));
  expect(videoEntries).toHaveLength(1);
  expect(videoEntries[0]).toContain('<loc>https://pplale.vercel.app/intro-movie/</loc>');
  expect(videoEntries[0]).toContain('<video:content_loc>https://pplale.vercel.app/videos/pplale-intro-v1.h264.mp4</video:content_loc>');
  expect(xml).not.toContain('<lastmod>');
});

test.describe('play links without JavaScript', () => {
  test.use({ javaScriptEnabled: false, reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });

  test('community links to the VRChat group, deck builder and Discord', async ({ page }) => {
    await page.goto('/');
    const menu = page.getByRole('navigation', { name: 'メニュー', exact: true });
    await expect(menu.getByRole('link', { name: 'ブラウザでプレイ' })).toHaveAttribute('href', '/game/');
    await menu.getByRole('link', { name: 'VRChatでプレイ' }).click();
    await expect(page).toHaveURL('/community/#vrchat');
    const guide = page.getByRole('region', { name: 'VRChatでプレイ' });
    await expect(guide.getByRole('heading', { level: 2, name: 'VRChatでプレイ' })).toBeInViewport();
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://pplale.vercel.app/community/');
    const group = guide.getByRole('link', { name: 'VRChatグループに参加' });
    await expect(group).toHaveAttribute('href', 'https://vrc.group/PPLALE.7034');
    await expect(group).toHaveAttribute('target', '_blank');
    await expect(guide.getByText('PPLALE.7034', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /Discordに参加/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: '大会', exact: true })).toBeVisible();
    await guide.getByRole('link', { name: 'デッキをつくる' }).click();
    await expect(page).toHaveURL('/build/');
  });
});

test.describe('watch page without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('renders video controls and links back to the homepage', async ({ page, request }) => {
    await page.goto('/intro-movie/');
    const title = 'ぷぷりえーる 紹介ムービー';
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://pplale.vercel.app/intro-movie/');
    const video = page.locator('video');
    await expect(video).toHaveCount(1);
    await expect(video).toBeInViewport();
    await expect(video).toHaveJSProperty('controls', true);
    await expect(video).toHaveJSProperty('autoplay', false);
    const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(schema).toMatchObject({ '@type': 'VideoObject', name: title, duration: 'PT59S', uploadDate: '2026-11-05T02:44:08+09:00' });
    expect(schema.thumbnailUrl).toBe(`https://pplale.vercel.app${await video.getAttribute('poster')}`);
    const sources = await video.locator('source').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')));
    expect(sources.map(src => `https://pplale.vercel.app${src}`)).toContain(schema.contentUrl);
    const media = await request.get(new URL(schema.contentUrl).pathname, { headers: { Range: 'bytes=0-31' } });
    expect(media.status()).toBe(206);
    expect(media.headers()['content-type']).toBe('video/mp4');
    const thumbnail = await request.head(new URL(schema.thumbnailUrl).pathname);
    expect(thumbnail.ok()).toBe(true);
    expect(thumbnail.headers()['content-type']).toBe('image/webp');
    await page.getByRole('link', { name: 'トップページへ' }).click();
    await expect(page).toHaveURL('/');
  });
});

for (const width of [320, 390, 1280]) {
  test(`illustrated home links fit and load at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const section = page.getByRole('region', { name: /もっと、/ });
    await section.scrollIntoViewIfNeeded();
    await expect(section.getByRole('link')).toHaveCount(5);
    const images = section.locator('img');
    await expect(images).toHaveCount(6);
    for (const img of await images.all()) {
      await expect.poll(() => img.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true);
    }
    await expect(section.getByRole('link', { name: /ブラウザで対戦/ }).locator('img')).toHaveAttribute('src', /baner.webp/);
    const font = await section.locator('h3').first().evaluate(el => getComputedStyle(el).fontFamily);
    expect(font).toMatch(/Mochiy[ _]Pop[ _]One/);
    const loaded = await page.evaluate(async family => {
      const faces = await document.fonts.load(`400 20px ${family}`, '対戦大会画像構築');
      return faces.length > 0 && faces.every(face => face.status === 'loaded');
    }, font);
    expect(loaded).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const link of await section.getByRole('link').all()) {
      const bounds = await link.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    }
    await expect(page.getByText('ルールを知って、推しといっしょに遊ぼう！')).toHaveCount(0);
    const contrast = await page.evaluate(() => {
      function luminance(value) {
        const channels = value.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => {
          const c = v / 255;
          return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
        });
        return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
      }
      return [...document.querySelectorAll('#game-introduction-heading, #tools-heading')].map(el => {
        const text = getComputedStyle(el);
        let background = el;
        while (getComputedStyle(background).backgroundColor === 'rgba(0, 0, 0, 0)') background = background.parentElement;
        const values = [luminance(text.color), luminance(getComputedStyle(background).backgroundColor)].sort((a, b) => a - b);
        return { text: el.textContent, ratio: (values[1] + .05) / (values[0] + .05), fill: text.webkitTextFillColor };
      });
    });
    for (const heading of contrast) {
      expect(heading.ratio, heading.text).toBeGreaterThanOrEqual(4.5);
      expect(heading.fill).not.toBe('transparent');
    }
    await section.screenshot({ path: info.outputPath('illustrated-links.png') });
    await page.getByRole('region', { name: 'ゲームについて', exact: true }).screenshot({ path: info.outputPath('game-introduction.png') });
  });
}
