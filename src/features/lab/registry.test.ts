import test from 'node:test';
import assert from 'node:assert/strict';
import { labApps } from './registry.ts';
import { getLabAppLoader } from '../apps/loaders.ts';

test('应用入口唯一且对应可加载的注册路径', () => {
  assert.equal(new Set(labApps.map((app) => app.slug)).size, labApps.length);
  for (const app of labApps) {
    assert.equal(app.href, '/lab/' + app.slug);
    assert.equal(typeof getLabAppLoader(app.slug), 'function');
  }
  assert.equal(getLabAppLoader('constructor'), undefined);
});
