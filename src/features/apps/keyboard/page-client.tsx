'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { sampleLimit, type Round } from './counter';
import { useKeyboardSettings, validDuration, type Settings } from './use-keyboard-settings';
import { useRound } from './use-round';

const buttons = ['左键', '中键', '右键'];
type Device = 'keyboard' | 'mouse';
const control =
  'min-h-10 rounded-(--radius-sm) px-3 text-sm font-semibold enabled:cursor-pointer enabled:hover:bg-accent-wash enabled:hover:text-accent enabled:active:bg-accent-wash disabled:opacity-60';
const primary =
  'min-h-11 w-40 rounded-(--radius-md) bg-accent font-semibold text-background hover:bg-accent-hover active:bg-accent-hover cursor-pointer disabled:opacity-50';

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
  const { settings, save } = useKeyboardSettings();
  const [device, setDevice] = useState<Device>('keyboard');
  const [button, setButton] = useState(0);
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const pendingKey = useRef<string | null>(null);
  const keyboard = device === 'keyboard';
  // 只保存可靠且超过当前纪录的成绩
  function onFinish(result: Round) {
    if (!result.lostFocus && !(keyboard && result.suspectPacing) && result.speed > settings[device]) {
      save({ [device]: result.speed });
    }
  }
  const { round, config, record, resetRound, cancel } = useRound(settings, onFinish);
  const { key, seconds } = config;
  const { running, finished, speed } = round;
  const target = keyboard ? key : buttons[button];
  const suspectPacing = keyboard && round.suspectPacing;
  const best = settings[device];
  const time = seconds ? seconds - round.elapsed / 1000 : round.elapsed / 1000;
  const duration = draft && validDuration(Number(draft)) ? Number(draft) : seconds;

  // 结束选键或清空本轮，只有主动修改配置时才保存
  function reset(changes?: Partial<Settings>) {
    if (changes) save(changes);
    resetRound();
    pendingKey.current = null;
    setSelecting(false);
    setDraft(null);
  }

  // 选键时仅记录物理键码，常规测试时保留表单和导航的键盘操作
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (!keyboard || event.isComposing || !event.code || event.code === 'Unidentified') return;
    // 切换键盘布局时不要让系统快捷键启动空格测试或更换选键
    if (event.metaKey && event.code === 'Space') return;
    const down = event.type === 'keydown';
    if (selecting) {
      event.preventDefault();
      if (down && !event.repeat) pendingKey.current = event.code;
      if (!down && pendingKey.current === event.code) reset({ key: event.code });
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

  // 保持失焦监听稳定
  const cancelOnBlur = useEffectEvent(() => {
    pendingKey.current = null;
    cancel(true);
  });

  // 离开窗口时取消未完成的按压
  useEffect(() => {
    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('keyup', handleKey, true);
    window.addEventListener('blur', cancelOnBlur);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('keyup', handleKey, true);
      window.removeEventListener('blur', cancelOnBlur);
    };
  }, []);

  // 提交自定义时长，空值或无效数字恢复原设置
  function commitDuration() {
    if (duration !== seconds) reset({ seconds: duration });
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
                onClick={() => {
                  pendingKey.current = null;
                  setSelecting(!selecting);
                }}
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
              record('press', event.timeStamp, duration);
            }}
            onPointerUp={(event) => {
              if (!keyboard && event.button === button && event.currentTarget.hasPointerCapture(event.pointerId))
                record('release', event.timeStamp);
            }}
            onPointerCancel={() => {
              if (!keyboard) cancel();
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
