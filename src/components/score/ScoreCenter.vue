<script setup lang="ts">
/**
 * ScoreCenter.vue · 牌桌中间的操作带
 *
 * 上下两条完全相同的控制带：下方玩家读下面那条，上方玩家读旋转 180° 的
 * 上面那条。谁都能够「下一回合」与「结束本局」，不必把手机转过来。
 */
import { computed } from 'vue';
import { END_TYPE_LABELS, winnerLabel } from '@/tools/score/model';
import type { GameState, SideId } from '@/tools/score/types';

const props = defineProps<{
  game: GameState;
  gameNo: number;
  wins: Record<SideId, number>;
  canNextGame: boolean;
}>();

const emit = defineEmits<{
  (e: 'next-round'): void;
  (e: 'end-game'): void;
  (e: 'next-game'): void;
  (e: 'end-match'): void;
}>();

const ended = computed(() => !!props.game.result);
const resultText = computed(() => {
  const result = props.game.result;
  if (!result) return '';
  const score = `${props.game.sides.a.score} : ${props.game.sides.b.score}`;
  return `${winnerLabel(result.winner)} · ${score} · ${END_TYPE_LABELS[result.type]}`;
});
const bo3Text = computed(() => `${props.wins.a} : ${props.wins.b}`);
</script>

<template>
  <div class="score-center">
    <div
      class="center-face flipped"
      data-center-face="b"
      role="group"
      aria-label="上方玩家操作"
    >
      <div class="cf-info">
        <template v-if="!ended">
          <span class="cf-round">第 {{ game.round }} 回合</span>
          <span class="cf-sep" aria-hidden="true">·</span>
          <span class="cf-active"><b>{{ game.active.toUpperCase() }}</b> 行动</span>
        </template>
        <template v-else>
          <span class="cf-round">第 {{ gameNo }} 局结束</span>
          <span class="cf-result">{{ resultText }}</span>
        </template>
        <span class="cf-bo3">BO3 {{ bo3Text }}</span>
      </div>
      <div class="cf-actions">
        <template v-if="!ended">
          <button type="button" class="cf-next" data-action="next-round" @click="emit('next-round')">
            下一回合
          </button>
          <button type="button" class="cf-end" data-action="end-game" @click="emit('end-game')">
            结束本局
          </button>
        </template>
        <template v-else>
          <button
            v-if="canNextGame"
            type="button"
            class="cf-next"
            data-action="next-game"
            @click="emit('next-game')"
          >
            开始下一局
          </button>
          <button type="button" class="cf-end" data-action="end-match" @click="emit('end-match')">
            结束整场
          </button>
        </template>
      </div>
    </div>

    <div
      class="center-face"
      data-center-face="a"
      role="group"
      aria-label="下方玩家操作"
    >
      <div class="cf-info">
        <template v-if="!ended">
          <span class="cf-round">第 {{ game.round }} 回合</span>
          <span class="cf-sep" aria-hidden="true">·</span>
          <span class="cf-active"><b>{{ game.active.toUpperCase() }}</b> 行动</span>
        </template>
        <template v-else>
          <span class="cf-round">第 {{ gameNo }} 局结束</span>
          <span class="cf-result">{{ resultText }}</span>
        </template>
        <span class="cf-bo3">BO3 {{ bo3Text }}</span>
      </div>
      <div class="cf-actions">
        <template v-if="!ended">
          <button type="button" class="cf-next" data-action="next-round" @click="emit('next-round')">
            下一回合
          </button>
          <button type="button" class="cf-end" data-action="end-game" @click="emit('end-game')">
            结束本局
          </button>
        </template>
        <template v-else>
          <button
            v-if="canNextGame"
            type="button"
            class="cf-next"
            data-action="next-game"
            @click="emit('next-game')"
          >
            开始下一局
          </button>
          <button type="button" class="cf-end" data-action="end-match" @click="emit('end-match')">
            结束整场
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.score-center {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--color-panel-border);
  border-bottom: 1px solid var(--color-panel-border);
  background: linear-gradient(180deg, #f7f4ec, #f2eee4);
}
.center-face {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: clamp(38px, 5.4vh, 46px);
  padding: 3px clamp(10px, 3vw, 22px);
}
.center-face.flipped {
  transform: rotate(180deg);
  border-top: 1px solid var(--color-panel-border);
  background: rgba(59, 74, 90, 0.035);
}
.cf-info {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
.cf-round {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: clamp(12px, 1.8vh, 14px);
  font-weight: 800;
  color: var(--color-text-primary);
}
.cf-sep {
  color: var(--color-text-subtle);
  font-size: 11px;
}
.cf-active {
  font-size: clamp(10.5px, 1.6vh, 12px);
  color: var(--color-text-muted);
}
.cf-active b {
  color: var(--color-brand);
  font-weight: 800;
}
.cf-result {
  font-size: clamp(10.5px, 1.6vh, 12px);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
}
.cf-bo3 {
  margin-left: 2px;
  padding: 0 6px;
  border: 1px solid var(--color-panel-border);
  border-radius: 999px;
  font-size: 9px;
  line-height: 1.7;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
  flex: 0 0 auto;
}
.cf-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}
.cf-next,
.cf-end {
  min-height: 30px;
  padding: 0 12px;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  transition: all 150ms;
}
.cf-next {
  border: 1px solid var(--color-brand);
  background: var(--color-brand);
  color: var(--color-brand-ink);
}
.cf-next:hover {
  filter: brightness(1.08);
}
.cf-end {
  border: 1px solid var(--color-panel-border);
  background: transparent;
  color: var(--color-text-muted);
}
.cf-end:hover {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}
@media (max-width: 360px) {
  .cf-bo3 {
    display: none;
  }
  .cf-next,
  .cf-end {
    padding: 0 8px;
    font-size: 11px;
  }
}
@media (max-height: 560px) {
  .center-face {
    min-height: 34px;
  }
  .cf-next,
  .cf-end {
    min-height: 27px;
  }
}
</style>
