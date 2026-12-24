'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Counter, initialRound, sampleLimit, type InputKind, type Round } from './counter';

const storageKey = 'vibe:keyboard:v1';
const buttons = ['左键', '中键', '右键'];
const defaults = { key: 'Space', seconds: 10, keyboard: 0, mouse: 0 };
type Device = 'keyboard' | 'mouse';
const control =
  'min-h-10 rounded-(--radius-sm) px-3 text-sm font-semibold enabled:cursor-pointer enabled:hover:bg-accent-wash enabled:hover:text-accent enabled:active:bg-accent-wash disabled:opacity-60';
const primary =
  'min-h-11 w-40 rounded-(--radius-md) bg-accent font-semibold text-background hover:bg-accent-hover active:bg-accent-hover cursor-pointer disabled:opacity-50';

// 读取并校验本机设置，隐私模式下仍可正常测试
function readSettings(): typeof defaults {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (
      data &&
      typeof data === 'object' &&
      'key' in data &&
      typeof data.key === 'string' &&
      /^[a-zA-Z0-9]{1,40}$/.test(data.key) &&
      'seconds' in data &&
      typeof data.seconds === 'number' &&
      validDuration(data.seconds) &&
      'keyboard' in data &&
      typeof data.keyboard === 'number' &&
      Number.isFinite(data.keyboard) &&
      data.keyboard >= 0 &&
      'mouse' in data &&
      typeof data.mouse === 'number' &&
      Number.isFinite(data.mouse) &&
      data.mouse >= 0
    )
      return { key: data.key, seconds: data.seconds, keyboard: data.keyboard, mouse: data.mouse };
  } catch {
    return defaults;
  }
  return defaults;
}

function validDuration(value: number): boolean {
  return Number.isSafeInteger(value * 1000) && Number.isInteger(value) && value >= 0;
}

// 显示输入设备的轮廓图标
function DeviceIcon({ device }: { device: Device }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    >
      {device === 'keyboard' ? (
        <>
          <rect x="1.5" y="5" width="21" height="14" rx="3" />
          <path d="M5 9h.2m3.3 0h.2m3.3 0h.2m3.3 0h.2m3.3 0h.2M5 12h.2m3.3 0h.2m3.3 0h.2m3.3 0h.2m3.3 0h.2M8 15h8" />
        </>
      ) : (
        <>
          <rect x="5" y="2" width="14" height="20" rx="7" />
          <path d="M12 6v4" />
        </>
      )}
    </svg>
  );
}

// 展示周期分布和输入异常，避免把事件排队时间误认成硬件延迟
function TimingDetails({ round }: { round: Round }) {
  const metrics = [
    ['平均间隔', round.mean],
    ['间隔抖动', round.jitter],
    ['最短间隔', round.min],
    ['最长间隔', round.max],
    ['P95 间隔', round.p95],
    ['P99 间隔', round.p99],
  ] as const;
  return (
    <section className="mt-4 rounded-(--radius-lg) border border-border p-4 md:p-6">
      <h2 className="text-base font-bold tracking-tight">
        按键间隔 <span className="text-sm font-normal text-secondary">（ms）</span>
      </h2>
      <dl className="my-4 grid grid-cols-3 gap-4 md:grid-cols-6">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-secondary md:text-sm">{label}</dt>
            <dd className="mt-1 font-semibold tabular-nums [overflow-wrap:anywhere]">
              {value === null ? '—' : value.toFixed(3)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-3 text-sm text-secondary tabular-nums">
        <span>最大处理延迟 {round.running || round.finished ? round.maxLag.toFixed(1) + ' ms' : '—'}</span>
        <span>已忽略重复按下 {round.repeats} 次</span>
      </p>
      {round.lostFocus && <p className="mt-2 text-sm text-error">测试期间窗口失焦，可能漏记按键，建议重测。</p>}
      {round.maxLag >= 50 && (
        <p className="mt-2 text-sm text-error">浏览器处理输入出现延迟，部分事件可能未及时送达。</p>
      )}
      <p className="mt-2 text-xs leading-relaxed text-secondary md:text-sm">
        间隔按相邻两次完整按键的按下时间计算，抖动为间隔标准差。P95 和 P99 表示 95% 和 99% 的间隔不超过该值。
        {round.hits > sampleLimit + 1 && '分位数仅统计最近 2 万个间隔。'}
      </p>
    </section>
  );
}

// 管理测试设置、输入事件和两种设备各自的最高成绩
export default function KeyboardApp() {
  const [saved, setSaved] = useState<typeof defaults | null>(null);
  const settings = saved ?? defaults;
  const [device, setDevice] = useState<Device>('keyboard');
  const [button, setButton] = useState(0);
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const counter = useRef<Counter | null>(null);
  const [round, setRound] = useState(initialRound);
  const { key, seconds } = settings;
  const keyboard = device === 'keyboard';
  const { running, finished, speed } = round;
  const target = keyboard ? key : buttons[button];
  const suspectPacing = keyboard && round.suspectPacing;
  const best = Math.max(settings[device], finished && !suspectPacing && !round.lostFocus ? speed : 0);
  const time = seconds ? seconds - round.elapsed / 1000 : round.elapsed / 1000;

  // 在客户端恢复设置，避免服务端渲染读取浏览器存储
  useEffect(() => {
    const id = requestAnimationFrame(() => setSaved(readSettings()));
    return () => cancelAnimationFrame(id);
  }, []);

  // 只在配置变更或打破纪录时写入本机
  useEffect(() => {
    if (!saved) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...saved, [device]: best }));
    } catch {
      // 存储不可用时保留本页成绩
    }
  }, [saved, device, best]);

  // 切换设置或重试时保留刚完成的纪录
  function reset(changes: Partial<typeof defaults> = {}) {
    setSaved({ ...settings, [device]: best, ...changes });
    counter.current = null;
    setRound(initialRound);
    setSelecting(false);
    setDraft(null);
  }

  // 首次输入立即启动，后续事件直接写计数器，不触发状态更新
  function record(kind: InputKind | 'start', time: number) {
    const first = counter.current === null;
    if (first && kind !== 'start' && kind !== 'press') return;
    const current = (counter.current ??= new Counter());
    if (first) current.begin(time, seconds);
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
        if (snapshot.finished) return;
      }
      id = requestAnimationFrame(refresh);
    }
    id = requestAnimationFrame(refresh);
    return () => cancelAnimationFrame(id);
  }, [running]);

  // 选键时仅记录物理键码，常规测试时保留表单和导航的键盘操作
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (!keyboard || event.isComposing || !event.code || event.code === 'Unidentified') return;
    // 切换键盘布局时不要让系统快捷键启动空格测试或更换选键
    if (event.metaKey && event.code === 'Space') return;
    const down = event.type === 'keydown';
    if (selecting) {
      event.preventDefault();
      if (!down) reset({ key: event.code });
      return;
    }
    if (event.code !== key || finished || draft !== null) return;
    if (
      down &&
      event.target instanceof Element &&
      event.target.closest('input,button,a,textarea,select,[contenteditable]')
    )
      return;
    event.preventDefault();
    record(down ? (event.repeat ? 'repeat' : 'press') : 'release', event.timeStamp);
  });

  // 离开窗口时取消未完成的按压
  useEffect(() => {
    const cancel = () => counter.current?.cancel(true);
    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('keyup', handleKey, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('keyup', handleKey, true);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  // 提交自定义时长，空值或无效数字恢复原设置
  function commitDuration() {
    if (draft && validDuration(Number(draft)) && Number(draft) !== seconds) reset({ seconds: Number(draft) });
    else setDraft(null);
  }

  return (
    <section
      className="mx-auto max-w-3xl text-foreground"
      onClick={(event) => {
        if (event.target instanceof Element) event.target.closest('button')?.blur();
      }}
    >
      <header className="my-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight md:text-[28px]">按键速度测试</h1>
        <div className="flex rounded-(--radius-md) border border-border p-1">
          {(['keyboard', 'mouse'] as const).map((item) => (
            <button
              key={item}
              disabled={running}
              aria-pressed={device === item}
              className={control + ' flex items-center gap-2 aria-pressed:bg-accent-wash aria-pressed:text-accent'}
              onClick={() => {
                reset();
                setDevice(item);
              }}
            >
              <DeviceIcon device={item} />
              {item === 'keyboard' ? '键盘' : '鼠标'}
            </button>
          ))}
        </div>
      </header>
      <div className="overflow-hidden rounded-(--radius-lg) border border-border">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 md:px-6">
          <div className="flex flex-wrap items-center gap-1 text-sm text-secondary">
            测试按键
            {keyboard ? (
              <button
                disabled={running}
                className={control + ' flex items-center gap-2 bg-accent-wash text-accent'}
                onClick={() => setSelecting(!selecting)}
              >
                {selecting ? '按下新键或点击取消' : key}
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                >
                  <path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4" />
                </svg>
              </button>
            ) : (
              buttons.map((name, index) => (
                <button
                  key={name}
                  disabled={running}
                  aria-pressed={button === index}
                  className={control + ' aria-pressed:text-accent aria-pressed:bg-accent-wash'}
                  onClick={() => {
                    reset();
                    setButton(index);
                  }}
                >
                  {name}
                </button>
              ))
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-secondary">
            测试时长
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              disabled={running || selecting}
              className="h-10 w-24 rounded-(--radius-sm) border border-border text-center text-base font-semibold text-foreground focus:border-accent"
              value={draft ?? seconds}
              onFocus={(event) => {
                setDraft(String(seconds));
                event.target.select();
              }}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commitDuration}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
            />{' '}
            秒
          </label>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-border py-6 text-center md:py-8">
          {[
            [seconds ? '剩余时间 (s)' : '已用时间 (s)', time.toFixed(1)],
            ['按键次数', round.hits],
            [suspectPacing ? '接收速度 (CPS)' : '速度 (CPS)', speed.toFixed(2)],
          ].map(([name, value]) => (
            <div key={name} className="min-w-0 px-1">
              <dt className="text-xs text-secondary md:text-sm">{name}</dt>
              <dd className="mt-2 text-[22px] font-bold tabular-nums md:text-4xl [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="px-4 md:px-6">
          <div
            className={
              'flex min-h-52 touch-manipulation flex-col items-center justify-center gap-5 rounded-(--radius-md) border border-dashed p-4 text-center select-none md:min-h-64 ' +
              (round.down ? 'border-accent bg-accent-wash' : 'border-border-strong bg-panel-background') +
              (!keyboard && !finished ? ' cursor-pointer' : '')
            }
            onContextMenu={(event) => {
              if (!keyboard) event.preventDefault();
            }}
            onPointerDown={(event) => {
              if (keyboard || finished || event.button !== button || !event.isPrimary) return;
              if (draft !== null && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              record('press', event.timeStamp);
            }}
            onPointerUp={(event) => {
              if (!keyboard && event.button === button && event.currentTarget.hasPointerCapture(event.pointerId))
                record('release', event.timeStamp);
            }}
            onPointerCancel={() => {
              if (!keyboard) counter.current?.cancel();
            }}
          >
            <span
              className={
                'flex min-h-16 max-w-full min-w-36 items-center justify-center gap-3 rounded-(--radius-md) border border-b-4 px-6 text-xl font-semibold [overflow-wrap:anywhere] ' +
                (round.down ? 'border-accent bg-accent text-background' : 'border-border-strong bg-background')
              }
            >
              <DeviceIcon device={device} />
              {selecting ? '?' : target}
            </span>
            <p role="status" className="text-sm text-secondary md:text-base">
              {selecting
                ? '按下并松开要测试的键'
                : suspectPacing
                  ? '按键事件约每 31 ms 到达一次，可能受输入法限速。本轮仅显示浏览器接收值，不计入最佳成绩。'
                  : round.settling
                    ? '正在统计截止前的按键…'
                    : finished
                      ? seconds + ' 秒内按键 ' + round.hits + ' 次，平均 ' + speed.toFixed(2) + ' CPS'
                      : keyboard
                        ? running
                          ? '连续按下并松开目标键'
                          : '按下上方按键或点击「开始」'
                        : running
                          ? '在此区域连续点击鼠标' + target
                          : '在此区域点击鼠标' + target + '开始'}
            </p>
            {keyboard && !selecting && (!running || suspectPacing) && (
              <p className="max-w-md text-sm leading-relaxed text-secondary">
                Windows 高频连发测试前，请按 <kbd className="font-semibold text-foreground">Win + 空格</kbd>{' '}
                切换到英语（美国）键盘，确认任务栏显示 ENG。
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 md:p-6">
          <p className="text-sm text-secondary">
            个人最佳 <strong className="ml-1 text-foreground">{best.toFixed(2)} CPS</strong>
          </p>
          <button
            className={primary}
            disabled={selecting || round.settling}
            onClick={(event) => {
              if (running || finished) reset();
              else record('start', event.timeStamp);
            }}
          >
            {running ? '重置' : finished ? '再试一次' : '开始'}
          </button>
        </div>
      </div>
      <TimingDetails round={round} />
      <div className="mt-6 space-y-2 text-sm leading-relaxed text-secondary">
        <p>
          {keyboard
            ? '点击键名可更换按键。长按只计一次，部分系统快捷键无法检测。'
            : '只统计测试区内的指定鼠标按键。使用触摸屏时，请选择左键。'}{' '}
          时长设为 0 可不限时计数。
        </p>
        <p>CPS 表示每秒完成的按键次数，反映连按速度，无法测量硬件输入延迟。</p>
      </div>
    </section>
  );
}
