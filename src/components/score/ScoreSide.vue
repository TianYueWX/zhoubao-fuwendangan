<script setup lang="ts">
/**
 * ScoreSide.vue · 牌桌一侧的记分面板
 *
 * 上方玩家那一侧整体旋转 180°，两个人面对面都能正着读。
 * 每侧只改自己的分与资源；撤销也只回退自己最后一次得分。
 */
import { computed } from 'vue';
import { Undo2 } from '@lucide/vue';
import { RESOURCE_LABELS } from '@/tools/score/model';
import {
  RESOURCE_KEYS,
  type GameState,
  type ResourceKey,
  type ScoreSource,
  type SideId
} from '@/tools/score/types';

const props = defineProps<{
  side: SideId;
  legend: string;
  game: GameState;
  wins: number;
  targetScore: number;
  flipped: boolean;
  clockText: string;
  clockOvertime: boolean;
  clockWarning: boolean;
  disabled: boolean;
}>();

const emit = defineEmits<{
  (e: 'score', source: ScoreSource): void;
  (e: 'undo'): void;
  (e: 'resource', key: ResourceKey, delta: number): void;
}>();

const mine = computed(() => props.game.sides[props.side]);
const isFirst = computed(() => props.game.first === props.side);
const isActive = computed(() => props.game.active === props.side);
const lastEvent = computed(() => {
  for (let i = props.game.events.length - 1; i >= 0; i -= 1) {
    const event = props.game.events[i]!;
    if (event.side === props.side) return event;
  }
  return null;
});
const canUndo = computed(() => !props.disabled && lastEvent.value !== null);
const reachedTarget = computed(
  () => props.targetScore > 0 && mine.value.score >= props.targetScore
);

const SOURCES: readonly { key: ScoreSource; label: string; hint: string }[] = [
  { key: 'conquer', label: '征服', hint: '征服战场 +1' },
  { key: 'hold', label: '据守', hint: '据守战场 +1' },
  { key: 'card', label: '卡牌', hint: '卡牌效果得分 +1' }
];

function addResource(key: ResourceKey): void {
  emit('resource', key, 1);
}

function subResource(key: ResourceKey): void {
  emit('resource', key, -1);
}
</script>

<template>
  <section
    class="score-side"
    :class="{ flipped, disabled }"
    :data-score-side="side"
    :aria-label="`${side.toUpperCase()} 方记分面板`"
  >
    <div class="side-inner">
      <header class="side-head">
        <div class="side-identity">
          <span class="side-letter">{{ side.toUpperCase() }} 方</span>
          <span class="side-legend">{{ legend || `玩家 ${side.toUpperCase()}` }}</span>
          <span class="side-tags">
            <span v-if="isFirst" class="side-tag">先手</span>
            <span v-if="isActive && !disabled" class="side-tag active-tag">行动中</span>
          </span>
        </div>
        <div class="side-tools">
          <span class="win-track" :aria-label="`已赢 ${wins} 局`">
            <span
              v-for="n in 3"
              :key="n"
              class="win-dot"
              :class="{ won: n <= wins }"
              aria-hidden="true"
            ></span>
          </span>
          <span
            class="side-clock"
            :class="{ warning: clockWarning, overtime: clockOvertime }"
            :title="clockOvertime ? '整轮时间已到，正在正计时' : '整轮剩余时间'"
          >
            <span class="clock-label">{{ clockOvertime ? '超时' : '整轮' }}</span>
            <span class="clock-value">{{ clockText }}</span>
          </span>
        </div>
      </header>

      <div class="score-line">
        <button
          type="button"
          class="undo-btn"
          :disabled="!canUndo"
          title="撤销本侧最后一次得分"
          aria-label="撤销本侧最后一次得分"
          @click="emit('undo')"
        >
          <Undo2 :size="17" aria-hidden="true" />
        </button>
        <div class="score-main">
          <span class="score-number" :class="{ 'is-target': reachedTarget }">{{ mine.score }}</span>
          <span class="score-target">/{{ targetScore }}</span>
        </div>
        <span class="score-spacer" aria-hidden="true"></span>
      </div>

      <div class="score-grid" role="group" aria-label="得分来源">
        <button
          v-for="source in SOURCES"
          :key="source.key"
          type="button"
          class="score-btn"
          :class="`src-${source.key}`"
          :data-score-source="source.key"
          :disabled="disabled"
          :title="source.hint"
          @click="emit('score', source.key)"
        >
          <span class="src-label">{{ source.label }}</span>
          <span class="src-plus">+1</span>
        </button>
      </div>

      <div class="res-row" role="group" aria-label="浮动资源">
        <div v-for="key in RESOURCE_KEYS" :key="key" class="res" :data-resource="key">
          <span class="res-label">{{ RESOURCE_LABELS[key] }}</span>
          <button
            type="button"
            class="res-step"
            :data-delta="-1"
            :disabled="disabled || mine[key] <= 0"
            :aria-label="`${RESOURCE_LABELS[key]} 减一`"
            @click="subResource(key)"
          >
            −
          </button>
          <span class="res-value">{{ mine[key] }}</span>
          <button
            type="button"
            class="res-step"
            :data-delta="1"
            :disabled="disabled || mine[key] >= 99"
            :aria-label="`${RESOURCE_LABELS[key]} 加一`"
            @click="addResource(key)"
          >
            ＋
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.score-side {
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  background: var(--color-card-bg);
}
.score-side.flipped .side-inner {
  transform: rotate(180deg);
}
.score-side.disabled .side-inner {
  opacity: 0.92;
}
.side-inner {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto auto;
  gap: clamp(3px, 0.8vh, 8px);
  padding: clamp(8px, 1.5vh, 15px) clamp(12px, 3vw, 24px);
  transition: transform 220ms ease;
}
.side-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}
.side-identity {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.side-letter {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: var(--color-text-subtle);
  text-transform: uppercase;
}
.side-legend {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: clamp(13px, 2.2vh, 18px);
  font-weight: 800;
  line-height: 1.3;
  color: var(--color-text-primary);
  max-width: 15ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.side-tags {
  display: inline-flex;
  gap: 5px;
}
.side-tag {
  padding: 1px 7px;
  border: 1px solid var(--color-panel-border);
  border-radius: 999px;
  font-size: 9.5px;
  line-height: 1.6;
  color: var(--color-text-subtle);
  white-space: nowrap;
}
.side-tag.active-tag {
  border-color: var(--color-brand-faint);
  background: var(--color-brand-soft);
  color: var(--color-brand);
  font-weight: 700;
}
.side-tools {
  display: flex;
  align-items: center;
  gap: clamp(8px, 2vw, 16px);
  flex-shrink: 0;
}
.win-track {
  display: inline-flex;
  gap: 5px;
  align-items: center;
}
.win-dot {
  width: 9px;
  height: 9px;
  border: 1px solid var(--color-brand-faint);
  border-radius: 50%;
  background: transparent;
}
.win-dot.won {
  border-color: var(--color-brand);
  background: var(--color-brand);
  box-shadow: 0 0 0 2px var(--color-brand-soft);
}
.side-clock {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}
.clock-label {
  font-size: 9px;
  letter-spacing: 0.14em;
  color: var(--color-text-subtle);
}
.clock-value {
  font-size: clamp(12px, 2.1vh, 17px);
  font-weight: 700;
  letter-spacing: 0.02em;
}
.side-clock.warning .clock-value {
  color: var(--color-brand);
}
.side-clock.overtime .clock-value {
  color: #fff;
  background: var(--color-brand);
  padding: 0 5px;
  border-radius: 4px;
}
.score-line {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) 40px;
  align-items: center;
  min-height: 0;
}
.undo-btn {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid var(--color-panel-border);
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-subtle);
  transition: all 160ms;
}
.undo-btn:hover:not(:disabled) {
  border-color: var(--color-brand);
  color: var(--color-brand);
  background: var(--color-brand-soft);
}
.undo-btn:disabled {
  opacity: 0.2;
}
.score-main {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 6px;
  min-width: 0;
}
.score-number {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: clamp(58px, 13vh, 116px);
  font-weight: 900;
  line-height: 0.92;
  letter-spacing: -0.02em;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
  transition: color 200ms;
}
.score-number.is-target {
  color: var(--color-brand);
}
.score-target {
  font-size: clamp(14px, 2.6vh, 22px);
  font-weight: 600;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
}
.score-spacer {
  width: 34px;
}
.score-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(6px, 1.4vw, 10px);
}
.score-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: clamp(42px, 6.2vh, 58px);
  border: 1px solid var(--color-panel-border);
  border-radius: 10px;
  background: var(--color-card-bg);
  font-size: clamp(13px, 1.9vh, 16px);
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--color-text-primary);
  transition: transform 120ms, filter 120ms, border-color 160ms, background 160ms;
  -webkit-tap-highlight-color: transparent;
}
.score-btn:active:not(:disabled) {
  transform: scale(0.97);
}
.score-btn:disabled {
  opacity: 0.4;
}
.score-btn.src-conquer {
  border-color: var(--color-brand-faint);
  background: var(--color-brand-soft);
  color: var(--color-brand);
}
.score-btn.src-hold {
  border-color: rgba(59, 74, 90, 0.28);
  background: rgba(59, 74, 90, 0.07);
  color: #33465a;
}
.score-btn.src-card {
  border-color: rgba(197, 155, 70, 0.45);
  background: rgba(197, 155, 70, 0.12);
  color: #7a5a17;
}
.src-plus {
  font-size: 0.72em;
  font-weight: 600;
  opacity: 0.72;
  font-variant-numeric: tabular-nums;
}
.res-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(8px, 2.4vw, 22px);
  flex-wrap: wrap;
  padding-top: 2px;
}
.res {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.res-label {
  margin-right: 2px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--color-text-subtle);
}
.res-step {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border: 1px solid var(--color-panel-border);
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 13px;
  line-height: 1;
}
.res-step:hover:not(:disabled) {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}
.res-step:disabled {
  opacity: 0.25;
}
.res-value {
  min-width: 20px;
  text-align: center;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

@media (max-height: 680px) {
  .score-number {
    font-size: clamp(48px, 11vh, 78px);
  }
  .score-btn {
    min-height: 38px;
  }
  .res-step {
    width: 23px;
    height: 23px;
  }
  .side-inner {
    gap: 3px;
    padding-top: 6px;
    padding-bottom: 6px;
  }
}

@media (max-height: 560px) {
  .score-number {
    font-size: 46px;
  }
  .side-tag {
    display: none;
  }
  .clock-label {
    display: none;
  }
  .score-btn {
    min-height: 34px;
  }
  .res-row {
    gap: 6px;
  }
}
</style>
