<script setup lang="ts">
/**
 * ScoreSetup.vue · 记分工具的准备页
 *
 * 只收四件事：两侧传奇（可空）、第一局先手、目标分、整轮时长。
 * 先手必须显式选择 —— 这一项要写进记录，不给默认值蒙混过去。
 */
import { computed, ref } from 'vue';
import { History, Shuffle } from '@lucide/vue';
import type { NewMatchInput, SideId } from '@/tools/score/types';

defineProps<{ historyCount: number }>();
const emit = defineEmits<{
  (e: 'start', input: NewMatchInput): void;
  (e: 'open-history'): void;
}>();

const legendA = ref('');
const legendB = ref('');
const first = ref<SideId | null>(null);
const targetScore = ref(8);
const roundMinutes = ref(60);

const canStart = computed(() => first.value !== null);

function rollFirst(): void {
  first.value = Math.random() < 0.5 ? 'a' : 'b';
}

function stepTarget(delta: number): void {
  targetScore.value = Math.min(11, Math.max(8, targetScore.value + delta));
}

function stepMinutes(delta: number): void {
  roundMinutes.value = Math.min(180, Math.max(10, roundMinutes.value + delta));
}

function submit(): void {
  if (!first.value) return;
  emit('start', {
    legends: { a: legendA.value, b: legendB.value },
    targetScore: targetScore.value,
    roundMinutes: roundMinutes.value,
    first: first.value
  });
}
</script>

<template>
  <div class="score-setup">
    <div class="setup-sheet">
      <span class="setup-eyebrow">Table Scorekeeper · 1v1 BO3</span>
      <h1 class="setup-title">记分工具</h1>
      <p class="setup-lede">
        双方共用一部手机。开始后，上方玩家那一半会旋转 180°，两人面对面都能正着读。
        只做手动记分，不自动判胜。
      </p>

      <form class="setup-form" @submit.prevent="submit">
        <div class="field-block">
          <span class="field-label">传奇 <em>可不填</em></span>
          <div class="legend-pair">
            <label class="legend-field">
              <span class="legend-side">A 方 · 下方</span>
              <input
                v-model="legendA"
                type="text"
                maxlength="24"
                placeholder="传奇名，例如 阿狸"
                autocomplete="off"
              />
            </label>
            <label class="legend-field">
              <span class="legend-side">B 方 · 上方</span>
              <input
                v-model="legendB"
                type="text"
                maxlength="24"
                placeholder="传奇名，可不填"
                autocomplete="off"
              />
            </label>
          </div>
          <p class="field-hint">不记录玩家名与牌组；历史里用「A 方 / B 方 + 传奇」区分。</p>
        </div>

        <div class="field-block">
          <span class="field-label">第一局先手</span>
          <div class="pick-line">
            <button
              type="button"
              class="pick-btn"
              :class="{ active: first === 'a' }"
              :aria-pressed="first === 'a'"
              @click="first = 'a'"
            >
              A 方先手
            </button>
            <button
              type="button"
              class="pick-btn"
              :class="{ active: first === 'b' }"
              :aria-pressed="first === 'b'"
              @click="first = 'b'"
            >
              B 方先手
            </button>
            <button type="button" class="pick-btn roll-btn" title="随机决定第一局先手" @click="rollFirst">
              <Shuffle :size="14" aria-hidden="true" />
              掷骰
            </button>
          </div>
          <p class="field-hint" :class="{ 'hint-warn': !first }">
            {{ first ? `已选：${first.toUpperCase()} 方先手` : '请选择第一局先手后再开始。' }}
          </p>
        </div>

        <div class="stepper-pair">
          <div class="stepper">
            <div class="stepper-head">
              <span class="field-label">目标分</span>
              <span class="stepper-value">{{ targetScore }}</span>
            </div>
            <div class="stepper-controls">
              <button type="button" aria-label="目标分减一" :disabled="targetScore <= 8" @click="stepTarget(-1)">−</button>
              <span class="stepper-scale">8 – 11</span>
              <button type="button" aria-label="目标分加一" :disabled="targetScore >= 11" @click="stepTarget(1)">＋</button>
            </div>
          </div>

          <div class="stepper">
            <div class="stepper-head">
              <span class="field-label">整轮时长</span>
              <span class="stepper-value">{{ roundMinutes }}<small> 分钟</small></span>
            </div>
            <div class="stepper-controls">
              <button type="button" aria-label="整轮时长减五分钟" :disabled="roundMinutes <= 10" @click="stepMinutes(-5)">−５</button>
              <span class="stepper-scale">10 – 180</span>
              <button type="button" aria-label="整轮时长加五分钟" :disabled="roundMinutes >= 180" @click="stepMinutes(5)">＋５</button>
            </div>
          </div>
        </div>

        <button type="submit" class="start-btn" :disabled="!canStart">开始对局</button>
        <p class="start-hint">整轮计时从开始后连续走，跨局不重置；每局用时单独记录。</p>
      </form>
    </div>

    <div class="setup-foot">
      <button type="button" class="history-link" @click="emit('open-history')">
        <History :size="15" aria-hidden="true" />
        本机记录 {{ historyCount }} 场
      </button>
      <p>记录只存在这台设备上，清空浏览器数据会丢失。</p>
    </div>
  </div>
</template>

<style scoped>
.score-setup {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: clamp(20px, 5vh, 52px) 20px 36px;
}
.setup-sheet {
  padding: clamp(22px, 4vw, 40px);
  border: 1px solid var(--color-card-border);
  border-radius: 16px;
  background:
    linear-gradient(180deg, rgba(251, 249, 243, 0.98), rgba(247, 244, 236, 0.92));
  box-shadow: 0 26px 60px -46px var(--color-shadow);
}
.setup-eyebrow {
  display: block;
  margin-bottom: 10px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--color-brand);
}
.setup-title {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: clamp(30px, 5vw, 44px);
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: 0.02em;
  color: var(--color-text-primary);
}
.setup-lede {
  max-width: 56ch;
  margin-top: 12px;
  font-size: 13.5px;
  line-height: 1.9;
  color: var(--color-text-muted);
}
.setup-form {
  margin-top: clamp(22px, 4vh, 34px);
}
.field-block + .field-block {
  margin-top: 22px;
}
.field-label {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--color-text-muted);
}
.field-label em {
  font-style: normal;
  font-weight: 500;
  font-size: 10.5px;
  letter-spacing: 0;
  color: var(--color-text-subtle);
}
.field-hint {
  margin-top: 8px;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--color-text-subtle);
}
.field-hint.hint-warn {
  color: var(--color-brand);
}
.legend-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 8px;
}
.legend-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.legend-side {
  font-size: 10.5px;
  letter-spacing: 0.1em;
  color: var(--color-text-subtle);
}
.legend-field input {
  width: 100%;
  min-height: 44px;
  padding: 0 13px;
  border: 1px solid var(--color-panel-border);
  border-radius: 9px;
  background: var(--color-card-bg);
  color: var(--color-text-primary);
  font-size: 14px;
  outline: none;
}
.legend-field input::placeholder {
  color: var(--color-text-subtle);
}
.legend-field input:focus-visible {
  border-color: var(--color-brand);
  box-shadow: 0 0 0 3px var(--color-brand-soft);
}
.pick-line {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  margin-top: 9px;
}
.pick-btn {
  min-height: 42px;
  padding: 0 18px;
  border: 1px solid var(--color-panel-border);
  border-radius: 9px;
  background: var(--color-card-bg);
  color: var(--color-text-muted);
  font-size: 13px;
  font-weight: 600;
  transition: all 160ms;
}
.pick-btn:hover {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}
.pick-btn.active {
  border-color: var(--color-brand);
  background: var(--color-brand);
  color: var(--color-brand-ink);
  box-shadow: 0 8px 18px -12px var(--color-brand-glow);
}
.roll-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-text-subtle);
}
.stepper-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 22px;
}
.stepper {
  padding: 12px 14px;
  border: 1px solid var(--color-panel-border);
  border-radius: 10px;
  background: var(--color-card-bg);
}
.stepper-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.stepper-value {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 24px;
  font-weight: 800;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}
.stepper-value small {
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-subtle);
}
.stepper-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 7px;
}
.stepper-controls button {
  width: 42px;
  height: 32px;
  border: 1px solid var(--color-panel-border);
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
}
.stepper-controls button:hover:not(:disabled) {
  border-color: var(--color-brand);
  color: var(--color-brand);
}
.stepper-controls button:disabled {
  opacity: 0.35;
}
.stepper-scale {
  flex: 1;
  text-align: center;
  font-size: 10.5px;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
}
.start-btn {
  width: 100%;
  min-height: 52px;
  margin-top: clamp(22px, 4vh, 32px);
  border-radius: 11px;
  background: var(--color-brand);
  color: var(--color-brand-ink);
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0.14em;
  box-shadow: 0 14px 28px -18px var(--color-brand-glow);
  transition: filter 160ms, opacity 160ms;
}
.start-btn:hover:not(:disabled) {
  filter: brightness(1.08);
}
.start-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.start-hint {
  margin-top: 10px;
  text-align: center;
  font-size: 11px;
  color: var(--color-text-subtle);
}
.setup-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 18px;
  padding: 0 4px;
}
.history-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 38px;
  padding: 0 14px;
  border: 1px solid var(--color-card-border);
  border-radius: 999px;
  background: var(--color-card-bg);
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
}
.history-link:hover {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}
.setup-foot p {
  font-size: 10.5px;
  color: var(--color-text-subtle);
}
@media (max-width: 640px) {
  .score-setup {
    padding: 18px 14px 28px;
  }
  .setup-sheet {
    padding: 20px 16px;
  }
  .legend-pair,
  .stepper-pair {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
