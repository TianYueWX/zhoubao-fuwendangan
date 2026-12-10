/* ================================================================
 * src/tools/score/model.ts
 *
 * 「记分工具」的纯逻辑层：不碰 Vue、不碰 localStorage。
 *
 * 所有修改函数都返回**新的 ScoreState**，不在入参上原地改。
 * 这样 store 可以安全地写回响应式单例，回归脚本也能直接断言。
 *
 * 刻意不做的事：
 *   · 不判胜负、不记胜局、不拦比分上限；
 *   · 不记回合、行动方、先手、得分来源；
 *   · 计时到 0 之后只继续正计时，不触发任何流程。
 * ============================================================== */

import {
  MAX_XP,
  ROUND_MS,
  STATE_VERSION,
  type ScoreState,
  type SideId,
  type SideScore
} from './types';

/* ──────────────────────── 小工具 ──────────────────────── */

export function isSideId(value: unknown): value is SideId {
  return value === 'a' || value === 'b';
}

function emptySide(): SideScore {
  return { score: 0, xp: 0 };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** JSON 深拷贝：结构化克隆对 Vue Proxy 不友好，数据本身是 JSON 安全的。 */
export function cloneState(state: ScoreState): ScoreState {
  return JSON.parse(JSON.stringify(state)) as ScoreState;
}

/* ──────────────────────── 构造 ──────────────────────── */

export function createState(now: number): ScoreState {
  return {
    v: STATE_VERSION,
    startedAt: now,
    sides: { a: emptySide(), b: emptySide() }
  };
}

/* ──────────────────────── 修改 ──────────────────────── */

/** 比分 +1；没有上限，工具不拦任何分数。 */
export function addPoint(state: ScoreState, side: SideId): ScoreState {
  const next = cloneState(state);
  next.sides[side].score += 1;
  return next;
}

/** 撤销本侧最后一次 +1；只回退自己，不碰对手，不会低于 0。 */
export function undoPoint(state: ScoreState, side: SideId): ScoreState {
  const next = cloneState(state);
  next.sides[side].score = Math.max(0, next.sides[side].score - 1);
  return next;
}

/** XP 步进，夹在 0–99。 */
export function adjustXp(state: ScoreState, side: SideId, delta: number): ScoreState {
  const next = cloneState(state);
  const current = next.sides[side].xp;
  next.sides[side].xp = Math.min(MAX_XP, Math.max(0, current + delta));
  return next;
}

/* ──────────────────────── 计时 ──────────────────────── */

/** 整轮剩余毫秒；负数表示已超时（进入正计时）。 */
export function remainingMs(state: ScoreState, now: number): number {
  return ROUND_MS - (now - state.startedAt);
}

function two(n: number): string {
  return String(n).padStart(2, '0');
}

/** 0 起算的时长：不足 1 小时用 MM:SS，超过用 H:MM:SS。 */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${two(minutes)}:${two(seconds)}`;
}

/** 倒计时：向上取整，开始瞬间显示 60:00 而不是 59:59。 */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${two(Math.floor(total / 60))}:${two(total % 60)}`;
}

/** 超时正计时，带加号。 */
export function formatOvertime(ms: number): string {
  return `+${formatDuration(Math.max(0, Math.floor(ms / 1000) * 1000))}`;
}

/** 剩余时间的显示文本与状态。 */
export function clockOf(state: ScoreState, now: number): {
  text: string;
  overtime: boolean;
  warning: boolean;
} {
  const remaining = remainingMs(state, now);
  if (remaining < 0) {
    return { text: formatOvertime(-remaining), overtime: true, warning: false };
  }
  return {
    text: formatCountdown(remaining),
    overtime: false,
    warning: remaining <= 5 * 60_000
  };
}

/* ──────────────────────── 校验（本机数据可能损坏） ──────────────────────── */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSideScore(value: unknown): value is SideScore {
  if (!isRecord(value)) return false;
  return (
    Number.isInteger(value.score) &&
    (value.score as number) >= 0 &&
    Number.isInteger(value.xp) &&
    (value.xp as number) >= 0 &&
    (value.xp as number) <= MAX_XP
  );
}

export function isScoreState(value: unknown): value is ScoreState {
  if (!isRecord(value)) return false;
  if (value.v !== STATE_VERSION) return false;
  if (!Number.isFinite(value.startedAt)) return false;
  if (!isRecord(value.sides)) return false;
  return isSideScore(value.sides.a) && isSideScore(value.sides.b);
}
