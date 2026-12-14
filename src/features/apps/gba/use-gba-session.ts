/** GBA 模拟器：ROM 加载、模拟器生命周期与存档同步 */

import {
  useEffect,
  useRef,
  useEffectEvent,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from 'react';
import { createGbaCheat, normalizeGbaCheatCode, sanitizeGbaCheats } from './cheats';
import { loadGbaCheats, saveGbaCheats } from './cheat-storage';
import { createGbaEmulator, type GbaEmulator } from './emulator';
import { copyBytesToArrayBuffer, readGbaRom } from './rom';
import { loadGbaSave, requestPersistentStorage, saveGbaSave } from './save-storage';
import { getNextGbaSpeed } from './speed';
import { afterGbaSave, confirmGbaReset } from './reset-confirmation';
import { GBA_KEY_BINDINGS } from './keyboard';
import type { GbaButton, GbaCheat, GbaPhase, GbaRom, GbaSpeed } from './types';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

// 返回弹窗内当前可通过键盘访问的元素
function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
}

// 将未知金手指异常转换为用户可理解的提示
function getCheatErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'mGBA 无法解析这组金手指代码。';
}

export interface GbaSessionState {
  phase: GbaPhase;
  errorMessage: string;
  loadingMessage: string;
  rom: GbaRom | null;
  muted: boolean;
  lastSavedAt: number | null;
  saveMessage: string;
  hasRenderedFrame: boolean;
  speed: GbaSpeed;
  cheats: GbaCheat[];
  draftCheats: GbaCheat[];
  isCheatModalOpen: boolean;
  cheatName: string;
  cheatCode: string;
  cheatError: string;
  isApplyingCheats: boolean;
  isTouchFullscreen: boolean;
}

export interface GbaSessionActions {
  handleFileChange: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleChooseRom: () => void;
  handleToggleTouchFullscreen: () => Promise<void>;
  handleTogglePause: () => void;
  handleReset: () => Promise<void>;
  handleSave: () => void;
  handleToggleMute: () => void;
  handleCycleSpeed: () => void;
  handleOpenCheats: () => void;
  handleCloseCheats: () => void;
  handleCheatBackdropClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  handleCheatNameChange: (value: string) => void;
  handleCheatCodeChange: (value: string) => void;
  handleAddCheat: () => void;
  handleUpdateCheat: (id: string, patch: Partial<Omit<GbaCheat, 'id'>>) => void;
  handleRemoveCheat: (id: string) => void;
  handleApplyCheats: () => Promise<void>;
  handleExportSave: () => void;
  handleButtonPress: (button: GbaButton) => void;
  handleButtonRelease: (button: GbaButton) => void;
}

export interface GbaSessionRefs {
  appRef: RefObject<HTMLDivElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  cheatDialogRef: RefObject<HTMLElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
}

export interface GbaSession {
  refs: GbaSessionRefs;
  state: GbaSessionState;
  actions: GbaSessionActions;
}

// 管理 GBA 的 WASM、存档、输入和金手指会话，页面只负责组合展示
export function useGbaSession(): GbaSession {
  // 保存应用根节点，作为移动端全屏横屏容器
  const appRef = useRef<HTMLDivElement>(null);
  // 保存 Canvas 节点，交给 mGBA WASM 绑定视频输出
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // 保存金手指弹窗节点，用于管理焦点循环
  const cheatDialogRef = useRef<HTMLElement>(null);
  // 保存文件选择器节点，允许顶部按钮重复选择同一个 ROM
  const fileInputRef = useRef<HTMLInputElement>(null);
  // 保存当前 WASM 模块，避免每次状态更新重新创建模拟器
  const emulatorRef = useRef<GbaEmulator | null>(null);
  // 保存当前 ROM 元数据，供存档和导出操作读取
  const romRef = useRef<GbaRom | null>(null);
  // 保存当前运行阶段给全局键盘监听使用
  const phaseRef = useRef<GbaPhase>('empty');
  // 保存当前按下的键，窗口失焦时可以逐个释放
  const pressedButtonsRef = useRef<Set<GbaButton>>(new Set());
  // 保存金手指弹窗状态，避免弹窗内输入触发游戏键盘控制
  const cheatModalRef = useRef(false);
  // 保存组件是否仍然挂载，避免异步加载完成后更新已卸载页面
  const mountedRef = useRef(true);
  // 保存当前存档写入函数，供 visibilitychange 监听器调用
  const persistSaveRef = useRef<() => Promise<boolean>>(async () => true);
  // 保存是否已经收到核心的存档变化通知
  const saveRevision = useRef(0);
  const saveDirtyRef = useRef(false);
  // 保存是否已经收到第一帧，避免每帧触发 React 重渲染
  const frameReadyRef = useRef(false);
  // 保存当前 ROM 加载请求编号，丢弃过期请求的异步结果
  const loadRequestRef = useRef(0);
  // 保存打开弹窗前的焦点，关闭后恢复键盘操作位置
  const previousCheatFocusRef = useRef<HTMLElement | null>(null);
  // 保存金手指应用状态，供稳定的弹窗键盘监听读取
  const isApplyingCheatsRef = useRef(false);

  // 管理模拟器所处阶段，驱动页面按钮和画面提示
  const [phase, setPhase] = useState<GbaPhase>('empty');
  // 管理当前错误文本，避免把 WASM 异常直接暴露给用户
  const [errorMessage, setErrorMessage] = useState('');
  // 管理 ROM 读取和 WASM 初始化阶段的提示文本
  const [loadingMessage, setLoadingMessage] = useState('准备加载 WASM 核心…');
  // 管理当前加载 ROM 的元数据
  const [rom, setRom] = useState<GbaRom | null>(null);
  // 管理静音按钮的显示状态
  const [muted, setMuted] = useState(false);
  // 管理最近一次成功保存的时间
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  // 管理存档状态提示
  const [saveMessage, setSaveMessage] = useState('尚未保存');
  // 管理画面是否已经收到第一帧，仅用于运行状态反馈
  const [hasRenderedFrame, setHasRenderedFrame] = useState(false);
  // 管理当前模拟器运行倍速，按工具栏按钮循环切换
  const [speed, setSpeed] = useState<GbaSpeed>(1);
  // 管理当前 ROM 的金手指列表与弹窗编辑草稿
  const [cheats, setCheats] = useState<GbaCheat[]>([]);
  const [draftCheats, setDraftCheats] = useState<GbaCheat[]>([]);
  const [isCheatModalOpen, setIsCheatModalOpen] = useState(false);
  const [cheatName, setCheatName] = useState('');
  const [cheatCode, setCheatCode] = useState('');
  const [cheatError, setCheatError] = useState('');
  const [isApplyingCheats, setIsApplyingCheats] = useState(false);
  // 管理移动端触屏控制是否处于全屏模式
  const [isTouchFullscreen, setIsTouchFullscreen] = useState(false);

  // 同步阶段引用，供不重新绑定的事件监听器读取最新状态
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // 同步金手指弹窗状态，阻止弹窗打开时向游戏转发键盘事件
  useEffect(() => {
    cheatModalRef.current = isCheatModalOpen;
  }, [isCheatModalOpen]);

  // 同步金手指应用状态，避免弹窗监听器因异步操作闭包过期
  useEffect(() => {
    isApplyingCheatsRef.current = isApplyingCheats;
  }, [isApplyingCheats]);

  // 将弹窗焦点限制在对话框内并锁定背景滚动
  useEffect(() => {
    if (!isCheatModalOpen) return undefined;

    const dialog = cheatDialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let animationFrameId = 0;

    // 处理弹窗内的 Escape 关闭与 Tab 焦点循环
    function handleCheatKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        if (!isApplyingCheatsRef.current) setIsCheatModalOpen(false);
        return;
      }

      if (event.key !== 'Tab' || !dialog) return;
      const focusableElements = getFocusableElements(dialog);
      if (focusableElements.length === 0) {
        event.preventDefault();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? lastElement : firstElement)?.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement?.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement?.focus();
      }
    }

    window.addEventListener('keydown', handleCheatKeyDown);
    animationFrameId = window.requestAnimationFrame(() => {
      if (dialog) getFocusableElements(dialog)[0]?.focus();
    });
    // 关闭金手指界面时恢复滚动与焦点，并清理监听和绘制任务
    return () => {
      window.removeEventListener('keydown', handleCheatKeyDown);
      window.cancelAnimationFrame(animationFrameId);
      document.body.style.overflow = previousOverflow;
      previousCheatFocusRef.current?.focus();
      previousCheatFocusRef.current = null;
    };
  }, [isCheatModalOpen]);

  // 判断 ROM 加载请求是否仍然拥有当前页面的写入权
  function isCurrentLoad(requestId: number): boolean {
    return mountedRef.current && loadRequestRef.current === requestId;
  }

  // 将当前存档写入 IndexedDB，并更新界面上的保存状态
  async function persistCurrentSave(): Promise<boolean> {
    const emulator = emulatorRef.current;
    const currentRom = romRef.current;
    if (!emulator || !currentRom) return true;

    const revision = saveRevision.current;
    try {
      const data = emulator.readSave();
      if (!data?.byteLength) {
        setSaveMessage('该 ROM 尚未创建电池存档');
        return !saveDirtyRef.current;
      }

      setSaveMessage('正在保存…');
      await saveGbaSave({
        coreVersion: emulator.getVersion(),
        data: copyBytesToArrayBuffer(data),
        romHash: currentRom.hash,
        updatedAt: Date.now(),
      });
      if (emulatorRef.current !== emulator || romRef.current !== currentRom) return false;
      if (revision !== saveRevision.current) {
        setSaveMessage('存档已更新，请重新保存');
        return false;
      }
      saveDirtyRef.current = false;
      if (mountedRef.current) {
        setLastSavedAt(Date.now());
        setSaveMessage('已保存到本机');
      }
      return true;
    } catch {
      if (mountedRef.current && emulatorRef.current === emulator && romRef.current === currentRom) {
        setSaveMessage('保存失败，请检查浏览器存储权限');
      }
      return false;
    }
  }

  // 创建实例、加载 ROM、应用金手指并恢复当前页面的运行设置
  async function createLoadedEmulator(
    nextRom: GbaRom,
    saveData: ArrayBuffer | null,
    nextCheats: readonly GbaCheat[],
    requestId: number,
  ): Promise<GbaEmulator> {
    if (!canvasRef.current) throw new Error('找不到 GBA 画布，无法启动模拟器。');

    frameReadyRef.current = false;
    setHasRenderedFrame(false);
    const nextEmulator = await createGbaEmulator(canvasRef.current, {
      // 首帧到达时仅为当前加载任务更新画面就绪状态
      onFrame: () => {
        if (!isCurrentLoad(requestId)) return;
        if (frameReadyRef.current) return;
        frameReadyRef.current = true;
        if (mountedRef.current) setHasRenderedFrame(true);
      },
      // 当前模拟器产生存档变更时标记需要持久化
      onSaveDirty: () => {
        if (emulatorRef.current === nextEmulator) {
          saveRevision.current++;
          saveDirtyRef.current = true;
        }
      },
    });

    try {
      nextEmulator.loadRom(nextRom, saveData ? new Uint8Array(saveData) : null);
      try {
        await nextEmulator.applyCheats(nextCheats);
      } catch (error) {
        if (!nextCheats.length) throw error;
        await nextEmulator.applyCheats([]);
      }
      nextEmulator.setSpeed(speed);
      if (muted) nextEmulator.setMuted(true);
      return nextEmulator;
    } catch (error) {
      nextEmulator.destroy();
      throw error;
    }
  }

  // 释放当前按键、保存存档并销毁旧的 WASM 实例
  async function stopCurrentEmulator(requestId?: number): Promise<boolean> {
    return afterGbaSave({
      save: persistCurrentSave,
      current: () => requestId === undefined || isCurrentLoad(requestId),
      onFailure: () => {
        emulatorRef.current?.pause();
        setPhase('paused');
      },
      // 完成存档后才释放旧会话资源
      proceed: () => {
        releaseAllButtons();
        emulatorRef.current?.destroy();
        emulatorRef.current = null;
        romRef.current = null;
      },
    });
  }

  // 读取文件、恢复存档并启动新的 GBA 会话
  async function handleFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !canvasRef.current) return;
    const requestId = loadRequestRef.current + 1;
    loadRequestRef.current = requestId;

    setPhase('loading');
    setErrorMessage('');
    setLoadingMessage('正在读取 ROM…');
    let loadingEmulator: GbaEmulator | null = null;
    try {
      const nextRom = await readGbaRom(
        file,
        // 仅为当前加载任务更新 ROM 文件读取进度
        ({ loaded, total }) => {
          if (isCurrentLoad(requestId)) {
            setLoadingMessage(`正在读取 ROM… ${Math.round((loaded / total) * 100)}%`);
          }
        },
      );
      if (!isCurrentLoad(requestId)) return;
      if (!(await stopCurrentEmulator(requestId))) return;
      setRom(nextRom);
      romRef.current = nextRom;
      setLoadingMessage('正在初始化 WASM 核心…');
      const storedSave = await loadGbaSave(nextRom.hash);
      if (!isCurrentLoad(requestId)) return;
      const storedCheats = loadGbaCheats(nextRom.hash);
      loadingEmulator = await createLoadedEmulator(nextRom, storedSave?.data ?? null, storedCheats, requestId);
      if (!isCurrentLoad(requestId)) {
        loadingEmulator.destroy();
        return;
      }
      emulatorRef.current = loadingEmulator;
      const activeCheats = loadingEmulator.getActiveCheats();
      const cheatsDisabled = storedCheats.length > 0 && activeCheats.length === 0;
      const displayedCheats = cheatsDisabled
        ? storedCheats.map((cheat) => ({ ...cheat, enabled: false }))
        : storedCheats;
      setCheats(displayedCheats);
      if (cheatsDisabled) saveGbaCheats(nextRom.hash, displayedCheats);
      saveDirtyRef.current = false;
      setSaveMessage(storedSave ? '已恢复本机存档' : '尚未保存');
      setLastSavedAt(storedSave?.updatedAt ?? null);
      setPhase('running');
      void requestPersistentStorage();
    } catch (error) {
      if (!isCurrentLoad(requestId)) {
        loadingEmulator?.destroy();
        return;
      }
      if (loadingEmulator && emulatorRef.current === loadingEmulator) {
        loadingEmulator.destroy();
        emulatorRef.current = null;
      }
      if (!(await stopCurrentEmulator(requestId))) return;
      setRom(null);
      setPhase('error');
      setErrorMessage(error instanceof Error ? error.message : '模拟器启动失败，请换一个 ROM 重试。');
    }
  }

  // 让文件选择器获得焦点，开始加载新的 ROM
  function handleChooseRom(): void {
    fileInputRef.current?.click();
  }

  // 切换移动端全屏，并在支持时锁定横屏方向
  async function handleToggleTouchFullscreen(): Promise<void> {
    const app = appRef.current;
    if (!app) return;

    try {
      if (document.fullscreenElement === app) {
        await document.exitFullscreen();
        return;
      }

      await app.requestFullscreen();
      try {
        const lockOrientation = Reflect.get(window.screen.orientation, 'lock');
        if (typeof lockOrientation === 'function') {
          await Reflect.apply(lockOrientation, window.screen.orientation, ['landscape']);
        }
      } catch {
        // 部分浏览器只支持全屏，不支持脚本锁定方向
      }
    } catch {
      // 当前浏览器拒绝全屏时保持普通页面布局
    }
  }

  // 暂停或恢复当前模拟器
  function handleTogglePause(): void {
    const emulator = emulatorRef.current;
    if (!emulator) return;
    if (phase === 'running') {
      emulator.pause();
      setPhase('paused');
    } else if (phase === 'paused') {
      emulator.resume();
      setPhase('running');
    }
  }

  // 二次确认后保存电池存档，再让核心重新加载当前 ROM
  async function handleReset(): Promise<void> {
    if (!emulatorRef.current || !romRef.current) return;
    if (!confirmGbaReset(window.confirm.bind(window))) return;

    const emulator = emulatorRef.current;
    const requestId = loadRequestRef.current;
    await afterGbaSave({
      save: persistCurrentSave,
      current: () => isCurrentLoad(requestId) && emulator === emulatorRef.current,
      proceed: () => {
        emulator.reset();
        setPhase('running');
      },
    });
  }

  // 手动触发一次电池存档写入
  function handleSave(): void {
    void persistCurrentSave();
  }

  // 切换模拟器音量，并在下一次切换时恢复默认音量
  function handleToggleMute(): void {
    const nextMuted = !muted;
    emulatorRef.current?.setMuted(nextMuted);
    setMuted(nextMuted);
  }

  // 循环切换运行倍速，并同步更新 mGBA 核心的实际执行速度
  function handleCycleSpeed(): void {
    const emulator = emulatorRef.current;
    if (!emulator) return;
    const nextSpeed = getNextGbaSpeed(speed);
    emulator.setSpeed(nextSpeed);
    setSpeed(nextSpeed);
  }

  // 打开金手指编辑弹窗，并复制当前列表作为可撤销草稿
  function handleOpenCheats(): void {
    const activeElement = document.activeElement;
    previousCheatFocusRef.current = activeElement instanceof HTMLElement ? activeElement : null;
    setDraftCheats(cheats.map((cheat) => ({ ...cheat })));
    setCheatName('');
    setCheatCode('');
    setCheatError('');
    setIsCheatModalOpen(true);
  }

  // 关闭金手指弹窗并放弃本次未应用的草稿修改
  function handleCloseCheats(): void {
    if (isApplyingCheats) return;
    setCheatError('');
    setIsCheatModalOpen(false);
  }

  // 点击弹窗遮罩时关闭金手指编辑器
  function handleCheatBackdropClick(event: ReactMouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) handleCloseCheats();
  }

  // 更新新增金手指的名称输入
  function handleCheatNameChange(value: string): void {
    setCheatName(value);
  }

  // 更新新增金手指的代码输入
  function handleCheatCodeChange(value: string): void {
    setCheatCode(value);
  }

  // 将顶部输入的代码追加到当前金手指草稿列表
  function handleAddCheat(): void {
    const normalizedCode = normalizeGbaCheatCode(cheatCode);
    if (!normalizedCode) {
      setCheatError('请输入至少一行金手指代码。');
      return;
    }

    setDraftCheats((current) => [...current, createGbaCheat({ name: cheatName, code: normalizedCode })]);
    setCheatName('');
    setCheatCode('');
    setCheatError('');
  }

  // 更新列表中指定金手指的名称、代码或启用状态
  function handleUpdateCheat(id: string, patch: Partial<Omit<GbaCheat, 'id'>>): void {
    setDraftCheats((current) => current.map((cheat) => (cheat.id === id ? { ...cheat, ...patch } : cheat)));
  }

  // 从编辑草稿中删除指定金手指
  function handleRemoveCheat(id: string): void {
    setDraftCheats((current) => current.filter((cheat) => cheat.id !== id));
  }

  // 在当前游戏进度上替换金手指，失败时保留可继续编辑的代码列表
  async function handleApplyCheats(): Promise<void> {
    const currentRom = romRef.current;
    const currentEmulator = emulatorRef.current;
    if (!currentRom || !currentEmulator || isApplyingCheats) return;

    const nextCheats = sanitizeGbaCheats(draftCheats);
    if (nextCheats.length !== draftCheats.length) {
      setCheatError('请填写代码或删除空白代码后再应用。');
      return;
    }

    const wasRunning = phase === 'running';

    setIsApplyingCheats(true);
    setCheatError('');

    try {
      for (const button of pressedButtonsRef.current) currentEmulator.release(button);
      pressedButtonsRef.current.clear();
      if (wasRunning) currentEmulator.pause();
      await currentEmulator.replaceCheats(nextCheats);
      setCheats(nextCheats);
      saveGbaCheats(currentRom.hash, nextCheats);
      setPhase(wasRunning ? 'running' : 'paused');
      setIsCheatModalOpen(false);
    } catch (error) {
      const actualCheats = currentEmulator.getActiveCheats();
      setCheats(actualCheats);
      saveGbaCheats(currentRom.hash, actualCheats);
      setPhase(wasRunning ? 'running' : 'paused');
      setCheatError(`应用失败：${getCheatErrorMessage(error)} 当前游戏进度已保留，请修正代码后重试。`);
    } finally {
      if (wasRunning) currentEmulator.resume();
      setIsApplyingCheats(false);
    }
  }

  // 把当前电池存档下载为 .sav 文件，方便用户自行备份
  function handleExportSave(): void {
    const data = emulatorRef.current?.readSave();
    const currentRom = romRef.current;
    if (!data?.byteLength || !currentRom) {
      setSaveMessage('当前没有可导出的电池存档');
      return;
    }

    const url = URL.createObjectURL(new Blob([copyBytesToArrayBuffer(data)], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${currentRom.name.replace(/\.gba$/i, '')}.sav`;
    link.click();
    URL.revokeObjectURL(url);
  }

  // 发送虚拟按键按下事件，并记录当前按键集合
  function handleButtonPress(button: GbaButton): void {
    if (!emulatorRef.current || phaseRef.current === 'empty' || phaseRef.current === 'error') return;
    emulatorRef.current.press(button);
    pressedButtonsRef.current.add(button);
  }

  // 发送虚拟按键释放事件，避免多个指针造成重复释放
  function handleButtonRelease(button: GbaButton): void {
    if (!pressedButtonsRef.current.has(button)) return;
    emulatorRef.current?.release(button);
    pressedButtonsRef.current.delete(button);
  }

  // 释放窗口失焦时仍然按住的所有虚拟按键
  function releaseAllButtons(): void {
    for (const button of pressedButtonsRef.current) emulatorRef.current?.release(button);
    pressedButtonsRef.current.clear();
  }

  useFullscreenReset(appRef, setIsTouchFullscreen, releaseAllButtons);
  // 导出存档写入函数，供页面隐藏或切换时的生命周期监听器调用
  useEffect(() => {
    persistSaveRef.current = persistCurrentSave;
  });

  // 绑定键盘、窗口失焦和页面隐藏事件
  useEffect(() => {
    // 处理键盘按下并转发为模拟器按键
    function handleKeyDown(event: KeyboardEvent): void {
      const button = GBA_KEY_BINDINGS[event.code];
      if (cheatModalRef.current || !button || (phaseRef.current !== 'running' && phaseRef.current !== 'paused')) return;
      event.preventDefault();
      if (!pressedButtonsRef.current.has(button)) handleButtonPress(button);
    }

    // 处理键盘抬起，避免模拟器保留粘滞按键
    function handleKeyUp(event: KeyboardEvent): void {
      const button = GBA_KEY_BINDINGS[event.code];
      if (!button) return;
      event.preventDefault();
      handleButtonRelease(button);
    }

    // 页面隐藏时暂停模拟器并尽力保存当前进度
    function handleVisibilityChange(): void {
      if (document.hidden) {
        releaseAllButtons();
        void persistSaveRef.current();
        if (phaseRef.current === 'running') {
          emulatorRef.current?.pause();
          setPhase('paused');
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releaseAllButtons);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    // 卸载输入监听，避免模拟器停止后继续接收键盘事件
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releaseAllButtons);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useAutoSave(phase, () => {
    if (saveDirtyRef.current) void persistSaveRef.current();
  });
  // 组件卸载时保存存档并释放 WASM 资源
  useEffect(() => {
    mountedRef.current = true;
    // 卸载时使加载任务失效、保存存档并释放模拟器资源
    return () => {
      loadRequestRef.current += 1;
      mountedRef.current = false;
      releaseAllButtons();
      void persistSaveRef.current();
      emulatorRef.current?.destroy();
      emulatorRef.current = null;
    };
  }, []);

  return {
    refs: { appRef, canvasRef, cheatDialogRef, fileInputRef },
    state: {
      phase,
      errorMessage,
      loadingMessage,
      rom,
      muted,
      lastSavedAt,
      saveMessage,
      hasRenderedFrame,
      speed,
      cheats,
      draftCheats,
      isCheatModalOpen,
      cheatName,
      cheatCode,
      cheatError,
      isApplyingCheats,
      isTouchFullscreen,
    },
    actions: {
      handleFileChange,
      handleChooseRom,
      handleToggleTouchFullscreen,
      handleTogglePause,
      handleReset,
      handleSave,
      handleToggleMute,
      handleCycleSpeed,
      handleOpenCheats,
      handleCloseCheats,
      handleCheatBackdropClick,
      handleCheatNameChange,
      handleCheatCodeChange,
      handleAddCheat,
      handleUpdateCheat,
      handleRemoveCheat,
      handleApplyCheats,
      handleExportSave,
      handleButtonPress,
      handleButtonRelease,
    },
  };
}

// 全屏变化时还原输入与方向锁定
function useFullscreenReset(
  appRef: RefObject<HTMLDivElement | null>,
  setIsTouchFullscreen: (active: boolean) => void,
  release: () => void,
) {
  const releaseAllButtons = useEffectEvent(release);
  // 同步浏览器全屏状态，并在离开全屏时释放所有触屏按键
  useEffect(() => {
    // 同步全屏状态并在退出时释放触屏按键
    function handleFullscreenChange(): void {
      const active = document.fullscreenElement === appRef.current;
      setIsTouchFullscreen(active);
      if (!active) {
        releaseAllButtons();
        try {
          window.screen.orientation?.unlock();
        } catch {
          // 浏览器不支持解锁方向时无需额外处理
        }
      }
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [appRef, setIsTouchFullscreen]);
}
// 只在运行时启动周期存档
function useAutoSave(phase: GbaPhase, save: () => void) {
  const tick = useEffectEvent(save);
  // 每 15 秒检查一次核心是否产生新存档并写入 IndexedDB
  useEffect(() => {
    if (phase !== 'running') return undefined;
    const interval = window.setInterval(() => {
      tick();
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [phase]);
}
