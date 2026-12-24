import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Counter, initialRound, type InputKind, type Round } from './counter';
import type { Settings } from './use-keyboard-settings';

type Options = Pick<Settings, 'key' | 'seconds'>;

// 固定本轮的键位和时长，其他标签页的设置下轮生效
export function useRound(options: Options, onFinish: (result: Round) => void) {
  const counter = useRef<Counter | null>(null);
  const [round, setRound] = useState(initialRound);
  const [active, setActive] = useState<Options | null>(null);
  const { running } = round;
  // 结算时读取最新成绩，不重启刷新循环
  const finish = useEffectEvent(onFinish);

  // 清除本轮计数和锁定的配置
  function resetRound() {
    counter.current = null;
    setRound(initialRound);
    setActive(null);
  }

  // 首次输入立即启动，后续事件直接写计数器，不触发状态更新
  function record(kind: InputKind | 'start', time: number, seconds = options.seconds) {
    const first = counter.current === null;
    if (first && kind !== 'start' && kind !== 'press') return;
    const current = (counter.current ??= new Counter());
    if (first) {
      current.begin(time, seconds);
      setActive({ key: options.key, seconds });
    }
    const now = performance.now();
    if (kind !== 'start') current.record(kind, time, now);
    if (first) setRound(current.snapshot(now));
  }

  // 每帧最多刷新一次，限制高刷屏上的渲染开销
  useEffect(() => {
    if (!running) return;
    let last = -Infinity;
    let id: number;
    // 在真实处理时刻读取快照，帧时间只用于节流
    function refresh(frame: number) {
      const current = counter.current;
      if (!current) return;
      if (frame - last >= 32) {
        last = frame;
        const snapshot = current.snapshot(performance.now());
        setRound(snapshot);
        if (snapshot.finished) {
          finish(snapshot);
          return;
        }
      }
      id = requestAnimationFrame(refresh);
    }
    id = requestAnimationFrame(refresh);
    return () => cancelAnimationFrame(id);
  }, [running]);

  // 取消未完成的按压
  function cancel(blur = false) {
    counter.current?.cancel(blur);
  }

  return { round, config: active ?? options, record, resetRound, cancel };
}
