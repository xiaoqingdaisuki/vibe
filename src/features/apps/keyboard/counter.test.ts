import assert from 'node:assert/strict';
import test from 'node:test';
import { Counter, sampleLimit } from './counter.ts';

test('持续出现约 15.6 ms 的双边间隔时提示排队，保留原始计数', () => {
  for (const hold of [15.625, 2]) {
    const c = new Counter();
    c.begin(0, 10);
    for (let i = 0; i < 320; i++) {
      const time = i * 31.25;
      c.record('press', time, time + 1);
      c.record('release', time + hold, time + hold + 1);
    }
    const result = c.snapshot(10000);
    assert.equal(result.suspectPacing, hold === 15.625);
    assert.equal(result.hits, 320);
    assert.equal(result.speed, 32);
  }
});

test('零秒模式忽略重复按下、重复松键和失焦前的未完成按键', () => {
  const c = new Counter();
  c.begin(0, 0);
  c.record('press', 1, 1);
  c.record('repeat', 2, 2);
  c.record('press', 3, 3);
  c.record('release', 4, 4);
  c.record('release', 5, 5);
  c.record('press', 6, 6);
  c.cancel(true);
  c.record('release', 7, 7);
  const result = c.snapshot(90000);
  assert.equal(result.running, true);
  assert.equal(result.lostFocus, true);
  assert.equal(result.hits, 1);
  assert.equal(result.repeats, 2);
  assert.equal(result.mean, null);
});

test('手动启动不计次，按事件时间接纳延迟送达的按键，严格排除截止点', () => {
  const c = new Counter();
  c.begin(100, 1);
  c.record('press', 90, 110);
  c.record('release', 110, 112);
  assert.equal(c.snapshot(1100).settling, true);
  c.record('press', 1000, 1300);
  c.record('release', 1090, 1400);
  c.record('press', 1095, 1410);
  c.record('release', 1100, 1411);
  assert.equal(c.snapshot(1500).settling, true);
  const result = c.snapshot(1700);
  assert.equal(result.finished, true);
  assert.equal(result.maxLag, 315);
  assert.equal(result.hits, 1);
  assert.equal(result.speed, 1);
  c.record('release', 1099, 1800);
  assert.equal(c.snapshot(1800).hits, 1);
});

test('一万次完整按键在不刷新界面的情况下仍按 1000 CPS 结算', () => {
  const c = new Counter();
  c.begin(10, 10);
  for (let i = 10; i < 10010; i++) {
    c.record('press', i, i + 400);
    c.record('release', i + 0.5, i + 401);
  }
  const result = c.snapshot(11000);
  assert.equal(result.finished, true);
  assert.equal(result.hits, 10000);
  assert.equal(result.speed, 1000);
  assert.equal(result.mean, 1);
  assert.equal(result.jitter, 0);
  assert.equal(result.p99, 1);
});

test('只比较完整周期的按下时间，分位数允许同一时间戳', () => {
  const c = new Counter();
  c.begin(0, 0);
  for (const time of [1, 1, 3, 7]) {
    c.record('press', time, time);
    c.record('release', time, time);
  }
  const result = c.snapshot(10);
  assert.equal(result.min, 0);
  assert.equal(result.max, 4);
  assert.equal(result.mean, 2);
  assert.equal(result.jitter, Math.sqrt(8 / 3));
  assert.equal(result.p95, 4);
  for (let i = 8; i < 8 + sampleLimit; i++) {
    c.record('press', i, i);
    c.record('release', i, i);
  }
  const latest = c.snapshot(30000);
  assert.equal(latest.p99, 1);
  assert.equal(latest.max, 4);
});
