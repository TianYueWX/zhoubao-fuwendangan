/* ================================================================
 * src/tools/score/storage.ts
 *
 * 「记分工具」的本机持久化。只有两个键：
 *   riftbound.score.current.v1   当前未完成的整场（含每局明细）
 *   riftbound.score.history.v1   已完成的整场，最多 100 场
 *
 * 数据损坏、版本不符、localStorage 不可用时一律当作「没有」——
 * 记分工具不能因为一条坏数据就白屏。写入失败也不抛错，界面照常可用。
 * ============================================================== */

import { isMatchState } from './model';
import {
  MAX_HISTORY,
  type MatchState,
  type SavedMatch
} from './types';

export const CURRENT_KEY = 'riftbound.score.current.v1';
export const HISTORY_KEY = 'riftbound.score.history.v1';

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

function writeJson(storage: StorageLike | null, key: string, value: unknown): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function isSavedMatch(value: unknown): value is SavedMatch {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.savedAt === 'number' &&
    Number.isFinite(row.savedAt) &&
    isMatchState(row.match)
  );
}

export function loadCurrent(storage: StorageLike | null = defaultStorage()): MatchState | null {
  const value = readJson(storage, CURRENT_KEY);
  return isMatchState(value) ? value : null;
}

export function saveCurrent(
  match: MatchState,
  storage: StorageLike | null = defaultStorage()
): boolean {
  return writeJson(storage, CURRENT_KEY, match);
}

export function clearCurrent(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(CURRENT_KEY);
  } catch {
    /* 忽略 */
  }
}

export function loadHistory(storage: StorageLike | null = defaultStorage()): SavedMatch[] {
  const value = readJson(storage, HISTORY_KEY);
  if (!Array.isArray(value)) return [];
  return value
    .filter(isSavedMatch)
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_HISTORY);
}

export function saveHistory(
  history: readonly SavedMatch[],
  storage: StorageLike | null = defaultStorage()
): boolean {
  return writeJson(storage, HISTORY_KEY, history.slice(0, MAX_HISTORY));
}

export function clearHistory(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(HISTORY_KEY);
  } catch {
    /* 忽略 */
  }
}

/** 新记录排最前；超出上限时删最旧。返回新数组，不改入参。 */
export function pushHistory(
  history: readonly SavedMatch[],
  match: MatchState,
  savedAt: number
): SavedMatch[] {
  return [{ savedAt, match }, ...history].slice(0, MAX_HISTORY);
}
