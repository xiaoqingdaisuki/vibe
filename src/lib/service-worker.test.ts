import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('缓存空间不足时保留在线响应，离线时仍能读取后备页面', async () => {
  const source = readFileSync('public/sw.js', 'utf8');
  for (const mode of ['navigate', 'cors']) {
    const result = await runInNewContext(source + '\nrespond(event,false)', {
      self: { addEventListener() {} },
      event: { request: { mode }, waitUntil() {} },
      caches: {
        open: async () => ({
          put: async () => {
            throw Error('quota');
          },
        }),
        match: async () => undefined,
      },
      fetch: async () => new Response('online'),
      Response,
    });
    assert.equal(await result.text(), 'online');
  }
  assert.equal(
    await runInNewContext(source + '\nrespond(event,false)', {
      self: { addEventListener() {} },
      event: { request: { mode: 'navigate' } },
      caches: { match: async (key: unknown) => (key === '/offline' ? 'offline' : undefined) },
      fetch: async () => {
        throw Error('offline');
      },
      Response,
    }),
    'offline',
  );
});
