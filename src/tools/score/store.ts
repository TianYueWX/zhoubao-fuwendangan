/* ================================================================
 * src/tools/score/store.ts
 *
 * 「记分工具」的响应式单例与自动落盘。
 *
 * 只有一份数据：当前场。每次操作立刻写 localStorage：
 *   · 刷新/误关页面，回来先问「继续上一场 / 重新开始」；
 *   · 计时靠 startedAt 计算，不依赖页面一直开着；
 *   · 没有历史、没有已完成记录。
 *
 * 这里不做任何规则判定，只把纯逻辑层的结果接进 Vue。
 * ============================================================== */

import { reactive } from 'vue';
import {
  addPoint as addPointTo,
  adjustXp as adjustXpIn,
  createState,
  undoPoint as undoPointTo
} from './model';
import { clearCurrent, loadCurrent, saveCurrent } from './storage';
import type { ScoreState, SideId } from './types';

export interface ScoreStoreState {
  ready: boolean;
  /** 当前生效的场 */
  state: ScoreState | null;
  /** 打开时发现本机有存档 —— 需要问一句继续还是重开 */
  asking: boolean;
}

export const scoreState = reactive<ScoreStoreState>({
  ready: false,
  state: null,
  asking: false
});

let saveFailures = 0;

/** 读一次本机数据；重复调用无副作用。 */
export function initScoreStore(now: number = Date.now()): void {
  if (scoreState.ready) return;
  const saved = loadCurrent();
  scoreState.state = saved ?? createState(now);
  scoreState.asking = saved !== null;
  if (!saved) saveCurrent(scoreState.state);
  scoreState.ready = true;
}

function commit(state: ScoreState): ScoreState {
  scoreState.state = state;
  if (!saveCurrent(state)) saveFailures += 1;
  return state;
}

/** 「继续上一场」：存档本来就是当前场，只关掉询问。 */
export function continueMatch(): void {
  scoreState.asking = false;
}

/** 「重新开始」：清空比分与 XP，计时从头走，立即落盘。 */
export function restartMatch(now: number = Date.now()): void {
  commit(createState(now));
  scoreState.asking = false;
}

export function addPoint(side: SideId): void {
  if (!scoreState.state) return;
  commit(addPointTo(scoreState.state, side));
}

export function undoPoint(side: SideId): void {
  if (!scoreState.state) return;
  commit(undoPointTo(scoreState.state, side));
}

export function adjustXp(side: SideId, delta: number): void {
  if (!scoreState.state) return;
  commit(adjustXpIn(scoreState.state, side, delta));
}

/** 丢弃当前场（离开工具等场景）。 */
export function discardMatch(): void {
  scoreState.state = null;
  scoreState.asking = false;
  clearCurrent();
}

/** 测试与诊断用：写入失败的累计次数（不参与界面）。 */
export function scoreSaveFailures(): number {
  return saveFailures;
}
