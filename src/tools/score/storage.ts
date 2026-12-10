/* ================================================================
 * src/tools/score/storage.ts
 *
 * 「记分工具」的本机持久化。只有一个键：
 *   riftbound.score.current.v2   当前场（比分、XP、计时起点）
 *
 * 旧版的 history 键在读取时顺手清掉 —— 瘦身后不再有历史。
 * 数据损坏、版本不符、localStorage 不可用时一律当作「没有」，
 * 写入失败也不抛错，界面照常可用。
 * ============================================================== */

import { isScoreState } from './model';
import type { ScoreState } from './types';

export const CURRENT_KEY = 'riftbound.score.current.v2';
/** 瘦身前的历史键，读到就删。 */
export const LEGACY_KEYS = ['riftbound.score.current.v1', 'riftbound.score.history.v1'];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readJson(storage: StorageLike | null, key: string): unknown {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function loadCurrent(storage: StorageLike | null = defaultStorage()): ScoreState | null {
  purgeLegacy(storage);
  const value = readJson(storage, CURRENT_KEY);
  return isScoreState(value) ? value : null;
}

export function saveCurrent(
  state: ScoreState,
  storage: StorageLike | null = defaultStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CURRENT_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearCurrent(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(CURRENT_KEY);
  } catch {
    /* 忽略 */
  }
}

/** 删除瘦身前遗留的键（历史与旧形状的当前场）。 */
export function purgeLegacy(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  for (const key of LEGACY_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      /* 忽略 */
    }
  }
}
