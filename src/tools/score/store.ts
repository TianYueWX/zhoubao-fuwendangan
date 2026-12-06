/* ================================================================
 * src/tools/score/store.ts
 *
 * 「记分工具」的响应式单例与自动落盘。
 *
 * 每次操作都立刻写 localStorage：
 *   · 用户中途刷新/误关页面，回来仍是同一场；
 *   · 整轮计时靠 startedAt 计算，不依赖页面一直开着；
 *   · 已完成的整场进入 history，当前场清空。
 *
 * 这里不做任何规则判定，只把纯逻辑层的结果接进 Vue。
 * ============================================================== */

import { reactive } from 'vue';
import {
  addScore as addScoreTo,
  adjustResource as adjustResourceIn,
  createMatch,
  endGame as endGameIn,
  endMatch as endMatchIn,
  nextRound as nextRoundIn,
  setActive as setActiveIn,
  startNextGame as startNextGameIn,
  undoScore as undoScoreIn
} from './model';
import {
  clearCurrent,
  clearHistory,
  loadCurrent,
  loadHistory,
  pushHistory,
  saveCurrent,
  saveHistory
} from './storage';
import type {
  GameEndType,
  MatchState,
  MatchWinner,
  NewMatchInput,
  ResourceKey,
  SavedMatch,
  ScoreSource,
  SideId
} from './types';

export interface ScoreStoreState {
  ready: boolean;
  match: MatchState | null;
  history: SavedMatch[];
}

export const scoreState = reactive<ScoreStoreState>({
  ready: false,
  match: null,
  history: []
});

let saveFailures = 0;

/** 读一次本机数据；重复调用无副作用。 */
export function initScoreStore(): void {
  if (scoreState.ready) return;
  scoreState.match = loadCurrent();
  scoreState.history = loadHistory();
  scoreState.ready = true;
}

function commit(match: MatchState): MatchState {
  scoreState.match = match;
  if (!saveCurrent(match)) saveFailures += 1;
  return match;
}

export function startMatch(input: NewMatchInput): MatchState {
  initScoreStore();
  return commit(createMatch(input));
}

export function addScore(side: SideId, source: ScoreSource): void {
  if (!scoreState.match) return;
  commit(addScoreTo(scoreState.match, side, source));
}

export function undoScore(side: SideId): void {
  if (!scoreState.match) return;
  commit(undoScoreIn(scoreState.match, side));
}

export function adjustResource(side: SideId, key: ResourceKey, delta: number): void {
  if (!scoreState.match) return;
  commit(adjustResourceIn(scoreState.match, side, key, delta));
}

export function nextRound(): void {
  if (!scoreState.match) return;
  commit(nextRoundIn(scoreState.match));
}

export function setActive(side: SideId): void {
  if (!scoreState.match) return;
  commit(setActiveIn(scoreState.match, side));
}

export function endGame(winner: MatchWinner, type: GameEndType): void {
  if (!scoreState.match) return;
  commit(endGameIn(scoreState.match, winner, type));
}

export function startNextGame(first: SideId): void {
  if (!scoreState.match) return;
  commit(startNextGameIn(scoreState.match, first));
}

/**
 * 结束整场：写历史、清当前。
 * 返回已结束的整场，供结果页当场展示（刷新后不再保留）。
 */
export function endMatch(winner: MatchWinner): MatchState | null {
  if (!scoreState.match) return null;
  const ended = endMatchIn(scoreState.match, winner);
  scoreState.history = pushHistory(scoreState.history, ended, Date.now());
  saveHistory(scoreState.history);
  scoreState.match = null;
  clearCurrent();
  return ended;
}

/** 不记录，直接放弃当前场。 */
export function abandonMatch(): void {
  scoreState.match = null;
  clearCurrent();
}

export function deleteSaved(matchId: string): void {
  scoreState.history = scoreState.history.filter((row) => row.match.id !== matchId);
  saveHistory(scoreState.history);
}

export function clearSavedHistory(): void {
  scoreState.history = [];
  saveHistory(scoreState.history);
  clearHistory();
}

/** 测试与诊断用：导出写入失败的累计次数（不参与界面）。 */
export function scoreSaveFailures(): number {
  return saveFailures;
}
