<script setup lang="ts">
/**
 * ScoreSide.vue · 牌桌一侧的记分面板
 *
 * 只有四样东西：比分、+1、撤销、XP。
 * 上方玩家那一侧整体旋转 180°，两个人面对面都能正着读。
 */
import { Undo2 } from '@lucide/vue';

defineProps<{
  side: 'a' | 'b';
  score: number;
  xp: number;
  flipped: boolean;
  clockText: string;
  clockOvertime: boolean;
  clockWarning: boolean;
}>();

const emit = defineEmits<{
  (e: 'point'): void;
  (e: 'undo'): void;
  (e: 'xp', delta: number): void;
}>();
</script>

<template>
  <section
    class="score-side"
    :class="{ flipped }"
    :data-score-side="side"
    :aria-label="`${side.toUpperCase()} 方记分面板`"
  >
    <div class="side-inner">
      <header class="side-head">
        <span class="side-letter">{{ side.toUpperCase() }} 方</span>
        <span
          class="side-clock"
          :class="{ warning: clockWarning, overtime: clockOvertime }"
          :title="clockOvertime ? '时间已到，正在正计时' : '整轮剩余时间'"
        >
          <span class="clock-label">{{ clockOvertime ? '超时' : '整轮' }}</span>
          <span class="clock-value">{{ clockText }}</span>
        </span>
      </header>

      <div class="score-main">
        <button
          type="button"
          class="undo-btn"
          :disabled="score <= 0"
          title="撤销本侧最后一次加分"
          aria-label="撤销本侧最后一次加分"
          @click="emit('undo')"
        >
          <Undo2 :size="17" aria-hidden="true" />
        </button>
        <span class="score-number">{{ score }}</span>
        <span class="score-spacer" aria-hidden="true"></span>
      </div>

      <button
        type="button"
        class="point-btn"
        :data-point="side"
        :aria-label="`${side.toUpperCase()} 方加一分`"
        @click="emit('point')"
      >
        ＋1
      </button>

      <div class="xp-row" role="group" aria-label="XP">
        <span class="xp-label">XP</span>
        <button
          type="button"
          class="xp-step"
          :data-delta="-1"
          :disabled="xp <= 0"
          aria-label="XP 减一"
          @click="emit('xp', -1)"
        >
          −
        </button>
        <span class="xp-value" :data-xp="side">{{ xp }}</span>
        <button
          type="button"
          class="xp-step"
          :data-delta="1"
          :disabled="xp >= 99"
          aria-label="XP 加一"
          @click="emit('xp', 1)"
        >
          ＋
        </button>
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
.side-inner {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto auto;
  gap: clamp(4px, 1vh, 10px);
  padding: clamp(8px, 1.6vh, 18px) clamp(14px, 3vw, 28px);
  transition: transform 220ms ease;
}

/* ── 身份行：一侧靠自己，一侧是倒计时 ── */
.side-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.side-letter {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.18em;
  color: var(--color-text-subtle);
  text-transform: uppercase;
}
.side-clock {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}
.clock-label {
  font-size: 9px;
  letter-spacing: 0.14em;
  color: var(--color-text-subtle);
}
.clock-value {
  font-size: clamp(13px, 2.2vh, 18px);
  font-weight: 700;
  letter-spacing: 0.02em;
}
.side-clock.warning .clock-value {
  color: var(--color-brand);
}
.side-clock.overtime .clock-value {
  color: #fff;
  background: var(--color-brand);
  padding: 0 6px;
  border-radius: 4px;
}

/* ── 比分主舞台 ── */
.score-main {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr) 38px;
  align-items: center;
  min-height: 0;
}
.score-number {
  justify-self: center;
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: clamp(46px, 24vh, 150px);
  font-weight: 900;
  line-height: 0.92;
  letter-spacing: -0.02em;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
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
.score-spacer {
  width: 34px;
}

/* ── +1：整行大按钮，贴着自己手边 ── */
.point-btn {
  width: 100%;
  min-height: clamp(52px, 9vh, 80px);
  border: 1px solid var(--color-brand-faint);
  border-radius: 12px;
  background: var(--color-brand-soft);
  color: var(--color-brand);
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: clamp(20px, 3.4vh, 28px);
  font-weight: 900;
  letter-spacing: 0.1em;
  transition: transform 120ms, filter 120ms;
  -webkit-tap-highlight-color: transparent;
}
.point-btn:active {
  transform: scale(0.985);
  filter: brightness(0.97);
}

/* ── XP 步进 ── */
.xp-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}
.xp-label {
  margin-right: 2px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--color-text-subtle);
}
.xp-step {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 1px solid var(--color-panel-border);
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 14px;
  line-height: 1;
}
.xp-step:hover:not(:disabled) {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}
.xp-step:disabled {
  opacity: 0.25;
}
.xp-value {
  min-width: 26px;
  text-align: center;
  font-size: 15px;
  font-weight: 700;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

@media (max-height: 560px) {
  .score-number {
    font-size: clamp(40px, 22vh, 96px);
  }
  .point-btn {
    min-height: 46px;
  }
  .side-inner {
    gap: 3px;
    padding-top: 6px;
    padding-bottom: 6px;
  }
}
</style>
