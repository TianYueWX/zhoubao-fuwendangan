<script setup lang="ts">
/**
 * ScoreGameList.vue · 整场里的逐局明细
 *
 * 历史抽屉与结果页共用。每局一行主信息 + 一行「得分来源」+ 一行「结束时资源」，
 * 让征服/据守/卡牌与 XP / 法力 / 符能这些值在赛后仍有据可查。
 */
import { formatDuration, gameElapsedMs } from '@/tools/score/model';
import type { GameState, ScoreSource, SideId } from '@/tools/score/types';

defineProps<{
  games: readonly GameState[];
  /** 当前局的实时时刻；历史记录里用不到 */
  now?: number;
}>();

const SOURCE_ORDER: readonly { key: ScoreSource; short: string }[] = [
  { key: 'conquer', short: '征' },
  { key: 'hold', short: '据' },
  { key: 'card', short: '卡' }
];

function sourceText(game: GameState, side: SideId): string {
  const counts: Record<ScoreSource, number> = { conquer: 0, hold: 0, card: 0 };
  for (const event of game.events) {
    if (event.side === side) counts[event.source] += 1;
  }
  return SOURCE_ORDER.map(({ key, short }) => `${short} ${counts[key]}`).join(' · ');
}
</script>

<template>
  <div class="game-list">
    <div
      v-for="(game, index) in games"
      :key="index"
      class="game-row"
      :data-game-no="index + 1"
    >
      <div class="gr-main">
        <span class="gr-no">第 {{ index + 1 }} 局</span>
        <span class="gr-first">先手 {{ game.first.toUpperCase() }}</span>
        <span
          class="gr-winner"
          :class="{
            'winner-a': game.result?.winner === 'a',
            'winner-b': game.result?.winner === 'b',
            'winner-draw': game.result?.winner === 'draw',
            'is-live': !game.result
          }"
        >
          {{
            game.result
              ? game.result.winner === 'draw'
                ? '平局'
                : `${game.result.winner.toUpperCase()} 方胜`
              : '进行中'
          }}
        </span>
        <span class="gr-score">{{ game.sides.a.score }} : {{ game.sides.b.score }}</span>
        <span class="gr-meta">
          {{ formatDuration(gameElapsedMs(game, now)) }} · {{ game.round }} 回合
        </span>
      </div>
      <div class="gr-res gr-src" data-game-sources>
        <span class="gr-res-label">得分来源</span>
        <span><b>A</b> {{ sourceText(game, 'a') }}</span>
        <span><b>B</b> {{ sourceText(game, 'b') }}</span>
      </div>
      <div class="gr-res">
        <span class="gr-res-label">资源 A / B</span>
        <span>XP {{ game.sides.a.xp }} / {{ game.sides.b.xp }}</span>
        <span>法力 {{ game.sides.a.mana }} / {{ game.sides.b.mana }}</span>
        <span>符能 {{ game.sides.a.energy }} / {{ game.sides.b.energy }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.game-list {
  display: flex;
  flex-direction: column;
}
.game-row {
  padding: 10px 0;
  border-bottom: 1px solid rgba(59, 74, 90, 0.1);
}
.game-row:last-child {
  border-bottom: none;
}
.gr-main {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.gr-no {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 13px;
  font-weight: 800;
  color: var(--color-text-primary);
}
.gr-first,
.gr-meta {
  font-size: 10.5px;
  color: var(--color-text-subtle);
}
.gr-winner {
  font-size: 10.5px;
  font-weight: 700;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--color-panel-border);
  color: var(--color-text-muted);
  line-height: 1.7;
}
.gr-winner.winner-a,
.gr-winner.winner-b {
  border-color: var(--color-brand-faint);
  background: var(--color-brand-soft);
  color: var(--color-brand);
}
.gr-winner.winner-draw {
  border-color: rgba(59, 74, 90, 0.28);
  background: rgba(59, 74, 90, 0.06);
}
.gr-winner.is-live {
  border-color: rgba(197, 155, 70, 0.45);
  background: rgba(197, 155, 70, 0.12);
  color: #7a5a17;
}
.gr-score {
  margin-left: auto;
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 16px;
  font-weight: 800;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}
.gr-res {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 3px;
  font-size: 10px;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
}
.gr-res-label {
  font-weight: 600;
  letter-spacing: 0.08em;
}
.gr-src {
  margin-top: 4px;
  color: var(--color-text-muted);
}
.gr-src b {
  margin-right: 2px;
  font-size: 9.5px;
  font-weight: 700;
  color: var(--color-brand);
}
</style>
