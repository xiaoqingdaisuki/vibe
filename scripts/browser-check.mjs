import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

// 使用临时端口启动生产服务，避免读取开发服务器的状态
const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
probe.close();
await once(probe, 'close');
const baseURL = 'http://127.0.0.1:' + port;
const server = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)],
  { stdio: 'inherit' },
);
let browser;
try {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw Error('Next 进程提前退出');
    if (
      await fetch(baseURL)
        .then((response) => response.ok)
        .catch(() => false)
    )
      break;
    await sleep(250);
  }
  browser = await chromium.launch({ channel: 'chrome' });
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 860 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(10000);
    await page.goto('/');
    await page
      .getByRole('button', { name: /Switch to dark theme/ })
      .first()
      .click();
    await page.waitForSelector('html[data-theme="dark"]');
    await page.reload();
    await page.waitForSelector('html[data-theme="dark"]');
    for (const path of ['/lab', '/blog', '/blog/vibe-log', '/game', '/lab/editor']) {
      const result = await page.goto(path);
      assert.equal(result.status(), 200, path);
      if (path === '/game') await page.waitForURL('**/lab/rpg');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + ' 横向溢出');
    }
    const editor = page.locator('[aria-busy="false"] textarea').first();
    await editor.fill('const restored = 42;');
    await page.waitForFunction(() =>
      Object.values(localStorage).some((value) => value.includes('const restored = 42;')),
    );
    await page.reload();
    await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('const restored = 42;'));

    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.context().setOffline(true);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('const restored = 42;'));
    await page.context().setOffline(false);
    await page.goto('/lab/skill');
    await page.getByRole('button', { name: /OpenAI Skills Catalog/ }).click();
    await page.getByText('Official skills catalog from OpenAI.').waitFor();
    await page.evaluate(() => localStorage.setItem('rss-subscriptions', '[]'));
    await page.route('**/api/rss?*', (route) =>
      route.fulfill({
        contentType: 'text/xml',
        body: '<rss version="2.0"><channel><title>Example</title><link>https://example.org/</link><description>Test</description></channel></rss>',
      }),
    );
    await page.goto('/lab/rss');
    await page.locator('input[type=file]').setInputFiles({
      name: 'test.opml',
      mimeType: 'application/xml',
      buffer: Buffer.from('<opml><body><outline xmlUrl="https://example.org/feed"/></body></opml>'),
    });
    await page.getByText('新增订阅 1 个').waitFor();
    await page.evaluate(() => {
      localStorage.setItem('vibe.agent.user.v1', JSON.stringify({ version: 1, userId: 'web_check' }));
      localStorage.setItem(
        'vibe.agent.conversation.v2',
        JSON.stringify({ version: 2, userId: 'web_check', conversationId: 'check' }),
      );
    });
    let finish;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    await page.route('**/api/capabilities**', (route) => route.fulfill({ json: { memory_enabled: false } }));
    await page.route('**/api/conversations/**', async (route) => {
      if (route.request().method() === 'DELETE') {
        await pending;
        return route.fulfill({ status: 204 });
      }
      const messages = Array.from({ length: 102 }, (_, i) => ({
        id: 'msg_' + i,
        role: i % 2 ? 'assistant' : 'user',
        content: '消息 ' + i,
        created_at: '2026-08-03T08:00:00.000Z',
      }));
      return route.fulfill({ json: { messages } });
    });
    await page.goto('/lab/agent');
    await page.getByText('消息 101', { exact: true }).first().waitFor();
    await page.getByRole('button', { name: '开启新会话' }).click();
    await page.getByRole('button', { name: '确认' }).click();
    await page.keyboard.press('Escape');
    await page.mouse.click(2, 2);
    assert.ok(await page.getByRole('dialog').isVisible());
    finish();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width + 'px 页面与编辑器恢复通过');
  }
} finally {
  server.kill();
  await browser?.close();
}
