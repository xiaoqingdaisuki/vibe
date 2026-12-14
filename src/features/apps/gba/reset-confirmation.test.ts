/** 验证GBA 模拟器：重启确认与存档保护策略的回归行为 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { afterGbaSave, confirmGbaReset, RESET_CONFIRMATION_MESSAGES } from './reset-confirmation.ts';

test('requires both reset confirmations in order', () => {
  const messages: string[] = [];
  const confirmed = confirmGbaReset((message) => {
    messages.push(message);
    return true;
  });

  assert.equal(confirmed, true);
  assert.deepEqual(messages, RESET_CONFIRMATION_MESSAGES);
});

test('stops reset confirmation after the first rejection', () => {
  const messages: string[] = [];
  const confirmed = confirmGbaReset((message) => {
    messages.push(message);
    return false;
  });

  assert.equal(confirmed, false);
  assert.deepEqual(messages, [RESET_CONFIRMATION_MESSAGES[0]]);
});

test('保存失败、事务中止和过期请求均不得销毁旧核心', async () => {
  let released = 0;
  const proceed = () => {
    released++;
  };
  const current = () => true;
  for (const save of [
    async () => false,
    async () => {
      throw Error('abort');
    },
  ]) {
    assert.equal(await afterGbaSave({ save, current, proceed }), false);
  }
  assert.equal(await afterGbaSave({ save: async () => true, current: () => false, proceed }), false);
  assert.equal(released, 0);
  assert.equal(await afterGbaSave({ save: async () => true, current, proceed }), true);
  assert.equal(released, 1);
});
