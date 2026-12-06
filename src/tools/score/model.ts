/* ================================================================
 * src/tools/score/model.ts
 *
 * 「记分工具」的纯逻辑层：不碰 Vue、不碰 localStorage。
 *
 * 所有修改函数都返回**新的 MatchState**，不在入参上原地改。
 * 这样 store 可以安全地把结果写回响应式单例，回归脚本也能直接断言。
 *
 * 刻意不做的事（用户选择「纯记分」）：
 *   · 不自动判胜、不拦截第 8 分、不判断最后一分限制；
 *   · 不自动进入额外回合、不自动套用「败方选先手」；
 *   · 不做 BO3 以外的赛制。
 * 工具只做两件规则之外的事：把 BO3 限制在 3 局内，以及把资源夹在 0–99。
 * ============================================================== */

import {
  DEFAULT_ROUND_MINUTES,
  DEFAULT_TARGET_SCORE,
  MATCH_VERSION,
  MAX_GAMES,
  MAX_RESOURCE,
  MAX_ROUND_MINUTES,
  MAX_TARGET_SCORE,
  MIN_ROUND_MINUTES,
  MIN_TARGET_SCORE,
  SCORE_SOURCES,
  SIDE_IDS,
  type GameEndType,
  type GameState,
  type MatchState,
  type MatchWinner,
  type NewMatchInput,
  type ResourceKey,
  type ScoreSource,
  type SideGameScore,
  type SideId
} from './types';

/* ──────────────────────── 小工具 ──────────────────────── */

export function isSideId(value: unknown): value is SideId {
  return value === 'a' || value === 'b';
}

export function otherSide(side: SideId): SideId {
  return side === 'a' ? 'b' : 'a';
}

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? Math.round(value) : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanLegend(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 24) : '';
}

function emptySide(): SideGameScore {
  return { score: 0, xp: 0, mana: 0, energy: 0 };
}

/** JSON 深拷贝：结构化克隆对 Vue Proxy 不友好，比赛数据本身是 JSON 安全的。 */
export function cloneMatch(match: MatchState): MatchState {
  return JSON.parse(JSON.stringify(match)) as MatchState;
}

/* ──────────────────────── 构造 ──────────────────────── */

export function createGame(first: SideId, now: number): GameState {
  return {
    first,
    round: 1,
    active: first,
    sides: { a: emptySide(), b: emptySide() },
    events: [],
    startedAt: now,
    endedAt: null,
    result: null
  };
}

export function normalizeInput(input: NewMatchInput): NewMatchInput {
  return {
    legends: {
      a: cleanLegend(input.legends.a),
      b: cleanLegend(input.legends.b)
    },
    targetScore: clampInt(
      input.targetScore,
      MIN_TARGET_SCORE,
      MAX_TARGET_SCORE,
      DEFAULT_TARGET_SCORE
    ),
    roundMinutes: clampInt(
      input.roundMinutes,
      MIN_ROUND_MINUTES,
      MAX_ROUND_MINUTES,
      DEFAULT_ROUND_MINUTES
    ),
    first: isSideId(input.first) ? input.first : 'a'
  };
}

export function createMatch(
  input: NewMatchInput,
  now = Date.now(),
  id = makeId('match')
): MatchState {
  const normalized = normalizeInput(input);
  return {
    v: MATCH_VERSION,
    id,
    createdAt: now,
    startedAt: now,
    endedAt: null,
    winner: null,
    config: {
      legends: { ...normalized.legends },
      targetScore: normalized.targetScore,
      roundMinutes: normalized.roundMinutes
    },
    games: [createGame(normalized.first, now)]
  };
}

/* ──────────────────────── 读取 ──────────────────────── */

export function currentGame(match: MatchState): GameState {
  return match.games[match.games.length - 1]!;
}

export function matchWins(match: MatchState): Record<SideId, number> {
  const wins: Record<SideId, number> = { a: 0, b: 0 };
  for (const game of match.games) {
    if (game.result && game.result.winner !== 'draw') wins[game.result.winner] += 1;
  }
  return wins;
}

export function gameCount(match: MatchState): number {
  return match.games.length;
}

export function canStartNextGame(match: MatchState): boolean {
  const game = currentGame(match);
  if (!game.result) return false;
  if (match.games.length >= MAX_GAMES) return false;
  const wins = matchWins(match);
  return wins.a < 2 && wins.b < 2;
}

/** 已经出现两胜，或三局全部结束 —— 仅用于界面提示，不代替手动结束。 */
export function matchIsDecided(match: MatchState): boolean {
  const wins = matchWins(match);
  if (wins.a >= 2 || wins.b >= 2) return true;
  return match.games.length >= MAX_GAMES && match.games.every((g) => !!g.result);
}

/** 结束对话框的参考值：胜局多者优先，相等则平局；用户仍可改。 */
export function suggestedWinner(match: MatchState): MatchWinner {
  const wins = matchWins(match);
  if (wins.a === wins.b) return 'draw';
  return wins.a > wins.b ? 'a' : 'b';
}

export function matchElapsedMs(match: MatchState, now = Date.now()): number {
  return Math.max(0, (match.endedAt ?? now) - match.startedAt);
}

export function gameElapsedMs(game: GameState, now = Date.now()): number {
  return Math.max(0, (game.endedAt ?? now) - game.startedAt);
}

/** 整轮剩余毫秒；负数表示已超时。 */
export function matchRemainingMs(match: MatchState, now = Date.now()): number {
  return match.config.roundMinutes * 60_000 - matchElapsedMs(match, now);
}

/** 某侧最后一条得分事件，没有则 null。 */
export function lastScoreEvent(
  match: MatchState,
  side: SideId
): { event: GameState['events'][number]; index: number } | null {
  const game = currentGame(match);
  for (let i = game.events.length - 1; i >= 0; i -= 1) {
    const event = game.events[i]!;
    if (event.side === side) return { event, index: i };
  }
  return null;
}

/* ──────────────────────── 修改 ──────────────────────── */

export function addScore(
  match: MatchState,
  side: SideId,
  source: ScoreSource,
  now = Date.now()
): MatchState {
  const next = cloneMatch(match);
  const game = currentGame(next);
  if (game.result) return next;
  game.sides[side].score += 1;
  game.events.push({
    id: makeId('score'),
    side,
    source,
    round: game.round,
    at: now
  });
  return next;
}

/** 撤销某一侧最后一次得分；只回退该侧，不碰对手。 */
export function undoScore(match: MatchState, side: SideId): MatchState {
  const next = cloneMatch(match);
  const game = currentGame(next);
  if (game.result) return next;
  for (let i = game.events.length - 1; i >= 0; i -= 1) {
    if (game.events[i]!.side !== side) continue;
    game.events.splice(i, 1);
    game.sides[side].score = Math.max(0, game.sides[side].score - 1);
    break;
  }
  return next;
}

export function adjustResource(
  match: MatchState,
  side: SideId,
  key: ResourceKey,
  delta: number
): MatchState {
  const next = cloneMatch(match);
  const game = currentGame(next);
  if (game.result) return next;
  const current = game.sides[side][key];
  game.sides[side][key] = Math.min(MAX_RESOURCE, Math.max(0, current + delta));
  return next;
}

export function nextRound(match: MatchState): MatchState {
  const next = cloneMatch(match);
  const game = currentGame(next);
  if (game.result) return next;
  game.round += 1;
  game.active = otherSide(game.active);
  return next;
}

export function setActive(match: MatchState, side: SideId): MatchState {
  const next = cloneMatch(match);
  const game = currentGame(next);
  if (game.result) return next;
  game.active = side;
  return next;
}

export function endGame(
  match: MatchState,
  winner: MatchWinner,
  type: GameEndType,
  now = Date.now()
): MatchState {
  const next = cloneMatch(match);
  const game = currentGame(next);
  if (game.result) return next;
  const safeType: GameEndType = winner === 'draw' ? 'draw' : type === 'draw' ? 'other' : type;
  game.endedAt = now;
  game.result = { winner, type: safeType };
  return next;
}

export function startNextGame(
  match: MatchState,
  first: SideId,
  now = Date.now()
): MatchState {
  if (!canStartNextGame(match)) return cloneMatch(match);
  const next = cloneMatch(match);
  next.games.push(createGame(first, now));
  return next;
}

export function endMatch(
  match: MatchState,
  winner: MatchWinner,
  now = Date.now()
): MatchState {
  const next = cloneMatch(match);
  next.endedAt = now;
  next.winner = winner;
  return next;
}

/* ──────────────────────── 格式化 ──────────────────────── */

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

/** 倒计时：向上取整，开始瞬间显示 60:00 而不是 59:59；分钟可超过 59。 */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${two(Math.floor(total / 60))}:${two(total % 60)}`;
}

/** 超时正计时，带加号。 */
export function formatOvertime(ms: number): string {
  return `+${formatDuration(Math.max(0, Math.floor(ms / 1000) * 1000))}`;
}

export function formatDateTime(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export const SOURCE_LABELS: Record<ScoreSource, string> = {
  conquer: '征服',
  hold: '据守',
  card: '卡牌'
};

export const END_TYPE_LABELS: Record<GameEndType, string> = {
  score: '得分结束',
  concede: '认输',
  penalty: '判罚',
  draw: '平局',
  other: '其他'
};

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  xp: 'XP',
  mana: '法力',
  energy: '符能'
};

export function winnerLabel(winner: MatchWinner): string {
  if (winner === 'draw') return '平局';
  return `${winner.toUpperCase()} 方`;
}

/* ──────────────────────── 校验（本机数据可能损坏） ──────────────────────── */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteInt(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min;
}

function isSideScore(value: unknown): value is SideGameScore {
  if (!isRecord(value)) return false;
  return (['score', 'xp', 'mana', 'energy'] as const).every((key) =>
    isFiniteInt(value[key])
  );
}

function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false;
  if (!isSideId(value.first) || !isSideId(value.active)) return false;
  if (!isFiniteInt(value.round, 1)) return false;
  if (!isRecord(value.sides) || !isSideScore(value.sides.a) || !isSideScore(value.sides.b)) {
    return false;
  }
  if (!Array.isArray(value.events)) return false;
  const eventsOk = value.events.every((event) => {
    if (!isRecord(event)) return false;
    return (
      typeof event.id === 'string' &&
      isSideId(event.side) &&
      SCORE_SOURCES.includes(event.source as ScoreSource) &&
      isFiniteInt(event.round, 1) &&
      isFiniteInt(event.at)
    );
  });
  if (!eventsOk) return false;
  if (!isFiniteInt(value.startedAt)) return false;
  if (value.endedAt !== null && !isFiniteInt(value.endedAt)) return false;
  if (value.result !== null) {
    if (!isRecord(value.result)) return false;
    const winner = value.result.winner;
    if (winner !== 'a' && winner !== 'b' && winner !== 'draw') return false;
    if (typeof value.result.type !== 'string') return false;
    if (!['score', 'concede', 'penalty', 'draw', 'other'].includes(value.result.type)) {
      return false;
    }
  }
  return true;
}

export function isMatchState(value: unknown): value is MatchState {
  if (!isRecord(value)) return false;
  if (value.v !== MATCH_VERSION) return false;
  if (typeof value.id !== 'string' || !value.id) return false;
  if (!isFiniteInt(value.createdAt) || !isFiniteInt(value.startedAt)) return false;
  if (value.endedAt !== null && !isFiniteInt(value.endedAt)) return false;
  if (value.winner !== null && value.winner !== 'a' && value.winner !== 'b' && value.winner !== 'draw') {
    return false;
  }
  if (!isRecord(value.config)) return false;
  const cfg = value.config;
  if (!isRecord(cfg.legends) || typeof cfg.legends.a !== 'string' || typeof cfg.legends.b !== 'string') {
    return false;
  }
  if (!isFiniteInt(cfg.targetScore, MIN_TARGET_SCORE)) return false;
  if (cfg.targetScore > MAX_TARGET_SCORE) return false;
  if (!isFiniteInt(cfg.roundMinutes, MIN_ROUND_MINUTES)) return false;
  if (cfg.roundMinutes > MAX_ROUND_MINUTES) return false;
  if (!Array.isArray(value.games) || value.games.length < 1 || value.games.length > MAX_GAMES) {
    return false;
  }
  if (!value.games.every(isGameState)) return false;
  return true;
}

export { SIDE_IDS };
