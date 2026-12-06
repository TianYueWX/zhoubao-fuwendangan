/* ================================================================
 * src/tools/score/types.ts
 *
 * 「记分工具」的数据形状。
 *
 * 口径(与站点主确认):
 *   · 1v1 BO3,双方共用一部手机,手动记分;
 *   · 每局记录比分来源(征服/据守/卡牌)、XP、法力、符能、先手、回合数;
 *   · 不记录玩家名/牌组,传奇可留空;
 *   · 整轮计时跨局连续,每局单独记用时;
 *   · 纯记分:不自动判胜、不拦截第 8 分、不自动套用规则。
 * ============================================================== */

export const SIDE_IDS = ['a', 'b'] as const;
export type SideId = (typeof SIDE_IDS)[number];

export const SCORE_SOURCES = ['conquer', 'hold', 'card'] as const;
export type ScoreSource = (typeof SCORE_SOURCES)[number];

export const RESOURCE_KEYS = ['xp', 'mana', 'energy'] as const;
export type ResourceKey = (typeof RESOURCE_KEYS)[number];

/** 本局结束方式。纯记分不判断，只如实记录。 */
export type GameEndType = 'score' | 'concede' | 'penalty' | 'draw' | 'other';

/** 本局/整场胜者；平局单独一个值。 */
export type MatchWinner = SideId | 'draw';

/** 每侧在当前局的比分与浮动资源。每开新局全部归零。 */
export interface SideGameScore {
  score: number;
  xp: number;
  mana: number;
  energy: number;
}

/** 一次得分事件。撤销按侧回退最后一条。 */
export interface ScoreEvent {
  id: string;
  side: SideId;
  source: ScoreSource;
  round: number;
  at: number;
}

export interface GameResult {
  winner: MatchWinner;
  type: GameEndType;
}

export interface GameState {
  /** 本局先手 */
  first: SideId;
  /** 当前回合，从 1 开始 */
  round: number;
  /** 当前行动玩家 */
  active: SideId;
  sides: Record<SideId, SideGameScore>;
  events: ScoreEvent[];
  startedAt: number;
  /** 未结束时为 null */
  endedAt: number | null;
  result: GameResult | null;
}

/** 整场配置：开始后不再改。 */
export interface MatchConfig {
  /** 传奇名，可为空字符串；不记录玩家名 */
  legends: Record<SideId, string>;
  /** 胜利分，默认 8（1v1 通常为 8） */
  targetScore: number;
  /** 整轮时长（分钟），默认 60 */
  roundMinutes: number;
}

/** 开始新对局时的输入。 */
export interface NewMatchInput extends MatchConfig {
  /** 第一局先手 */
  first: SideId;
}

export interface MatchState {
  v: 1;
  id: string;
  /** 创建时刻（开始第一局） */
  createdAt: number;
  /** 整轮计时起点；跨局不重置 */
  startedAt: number;
  /** 整场结束时刻 */
  endedAt: number | null;
  /** 整场结果；未结束时为 null */
  winner: MatchWinner | null;
  config: MatchConfig;
  games: GameState[];
}

/** 本机历史里的一场。 */
export interface SavedMatch {
  savedAt: number;
  match: MatchState;
}

export const MATCH_VERSION = 1;
export const MAX_GAMES = 3;
export const MAX_HISTORY = 100;
export const MAX_RESOURCE = 99;
export const DEFAULT_TARGET_SCORE = 8;
export const MIN_TARGET_SCORE = 8;
export const MAX_TARGET_SCORE = 11;
export const DEFAULT_ROUND_MINUTES = 60;
export const MIN_ROUND_MINUTES = 10;
export const MAX_ROUND_MINUTES = 180;
