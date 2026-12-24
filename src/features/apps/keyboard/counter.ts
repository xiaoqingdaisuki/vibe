export const sampleLimit = 20000;
const drainMs = 250;

export type InputKind = 'press' | 'release' | 'repeat';

// 在事件处理路径中只更新数字，独立于 React 的渲染节奏
export class Counter {
  private start: number | null = null;
  private deadline = Infinity;
  private settleAt = Infinity;
  private finished = false;
  private pressed: number | null = null;
  private previous: number | null = null;
  private previousRelease: number | null = null;
  private pacedPairs = 0;
  private hits = 0;
  private repeats = 0;
  private lostFocus = false;
  private maxLag = 0;
  private intervals: number[] = [];
  private mean = 0;
  private varianceSum = 0;
  private min = Infinity;
  private max = 0;
  private percentiles: number[] = [];
  private nextSummary = 0;

  // 手动开始和首次按下共用同一时间基准
  begin(time: number, seconds: number): void {
    if (this.start !== null) return;
    this.start = time;
    if (seconds) this.deadline = time + seconds * 1000;
  }

  // 只接纳在时间窗内发生的事件，处理延迟单独统计
  record(kind: InputKind, time: number, received: number): void {
    if (this.finished || this.start === null || time < this.start || time >= this.deadline) return;
    this.maxLag = Math.max(this.maxLag, received - time);
    if (received >= this.deadline) this.settleAt = received + drainMs;
    if (kind === 'repeat' || (kind === 'press' && this.pressed !== null)) {
      this.repeats++;
    } else if (kind === 'press') {
      this.pressed = time;
    } else if (this.pressed !== null && time >= this.pressed) {
      // 实测输入法排队时，按下和松开各占约 15.6 ms。仅按周期判断会误伤普通连发。
      if (
        this.previousRelease !== null &&
        Math.abs(this.pressed - this.previousRelease - 15.625) < 4 &&
        Math.abs(time - this.pressed - 15.625) < 4
      ) {
        this.pacedPairs++;
      }
      if (this.previous !== null) this.addInterval(this.pressed - this.previous);
      this.previous = this.pressed;
      this.previousRelease = time;
      this.pressed = null;
      this.hits++;
    }
  }

  // 在线计算完整按键周期的均值与总体方差，分位数仅保留最近样本
  private addInterval(value: number): void {
    this.intervals[(this.hits - 1) % sampleLimit] = value;
    const delta = value - this.mean;
    this.mean += delta / this.hits;
    this.varianceSum += delta * (value - this.mean);
    this.min = Math.min(this.min, value);
    this.max = Math.max(this.max, value);
  }

  // 取消当前未松开的按键，避免跨窗口配对
  cancel(blur = false): void {
    this.pressed = null;
    if (blur && this.start !== null && !this.finished) this.lostFocus = true;
  }

  // 首次观察到截止后仍等候排队输入，等待期不计入分母
  snapshot(now: number) {
    if (now >= this.deadline && this.settleAt === Infinity) this.settleAt = now + drainMs;
    const finalFrame = !this.finished && now >= this.settleAt;
    if (finalFrame) this.finished = true;
    const elapsed = this.start === null ? 0 : Math.max(0, Math.min(now, this.deadline) - this.start);
    if (this.intervals.length && (finalFrame || now >= this.nextSummary)) {
      const sorted = this.intervals.slice().sort((a, b) => a - b);
      this.percentiles = [0.95, 0.99].map((q) => sorted[Math.ceil(q * sorted.length) - 1]);
      this.nextSummary = now + 1000;
    }
    return {
      running: this.start !== null && !this.finished,
      settling: !this.finished && now >= this.deadline,
      finished: this.finished,
      elapsed,
      hits: this.hits,
      speed: elapsed ? Number(((this.hits * 1000) / elapsed).toFixed(2)) : 0,
      down: this.pressed !== null && now < this.deadline,
      repeats: this.repeats,
      // 只做异常提示，不用推算值替代真实收到的次数
      suspectPacing: this.hits >= 25 && this.pacedPairs >= (this.hits - 1) * 0.75,
      lostFocus: this.lostFocus,
      maxLag: this.maxLag,
      mean: this.hits > 1 ? this.mean : null,
      min: this.hits > 1 ? this.min : null,
      max: this.hits > 1 ? this.max : null,
      jitter: this.hits > 1 ? Math.sqrt(Math.max(0, this.varianceSum / (this.hits - 1))) : null,
      p95: this.percentiles[0] ?? null,
      p99: this.percentiles[1] ?? null,
    };
  }
}

export type Round = ReturnType<Counter['snapshot']>;
export const initialRound = new Counter().snapshot(0);
