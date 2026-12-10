/* ================================================================
 * src/tools/score/types.ts
 *
 * 「记分工具」的数据形状（瘦身版）。
 *
 * 口径：
 *   · 双方共用一部手机，上下分屏，对侧旋转 180°；
 *   · 每侧只有：比分、XP、撤销；整场共享一条 60 分钟倒计时；
 *   · 不记 BO3、不记胜局、不记回合与来源、不记玩家名与牌组；
 *   · 只存「当前场」，没有历史；刷新后询问继续或重新开始。
 * ============================================================== */

export const SIDE_IDS = ['a', 'b'] as const;
export type SideId = (typeof SIDE_IDS)[number];

/** 浮动资源只留 XP，夹在 0–99。 */
export const MAX_XP = 99;

/** 整轮倒计时时长：固定 60 分钟。 */
export const ROUND_MINUTES = 60;
export const ROUND_MS = ROUND_MINUTES * 60_000;

export const STATE_VERSION = 2;

/** 每侧在当前场的比分与 XP。 */
export interface SideScore {
  score: number;
  xp: number;
}

/** 当前场。整个工具只有这一个数据形状。 */
export interface ScoreState {
  v: typeof STATE_VERSION;
  /** 计时起点；刷新、继续都不重置，只有「重新开始」才换 */
  startedAt: number;
  sides: Record<SideId, SideScore>;
}
