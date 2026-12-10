<script setup lang="ts">
/**
 * ScoreBoardView.vue · 记分工具（小工具）
 *
 * 两人共用一部手机，上下分屏；上方玩家那一半旋转 180°。
 * 每侧只有比分、+1、撤销、XP；共享一条 60 分钟倒计时（超时转正计时）。
 *
 * 数据只在本机：只有「当前场」落在 localStorage。
 * 打开时若发现存档，问一句「继续上一场 / 重新开始」。
 * 不判胜负、不联网、不导出、没有历史。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ArrowLeft, Maximize2 } from '@lucide/vue';
import ScoreDialog from '@/components/score/ScoreDialog.vue';
import ScoreSide from '@/components/score/ScoreSide.vue';
import { navigate } from '@/router/hash';
import { clockOf } from '@/tools/score/model';
import {
  addPoint,
  adjustXp,
  continueMatch,
  initScoreStore,
  restartMatch,
  scoreState,
  undoPoint
} from '@/tools/score/store';
import type { SideId } from '@/tools/score/types';

/* 只读测试钩子：与站点其它工具同一套路，不新增任何能力 */
if (typeof window !== 'undefined') {
  (window as unknown as { __scoreStore?: unknown }).__scoreStore = scoreState;
}

const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;

/* ── 最大化：顶栏整条消失，退出靠浏览器返回 ── */
const MAX_KEY = 'scoreMax';
const maximized = ref(false);

function readMax(): boolean {
  const state = history.state as Record<string, unknown> | null | undefined;
  return !!state && state[MAX_KEY] === true;
}

function enterMax(): void {
  const prev = (history.state ?? {}) as Record<string, unknown>;
  history.pushState({ ...prev, [MAX_KEY]: true }, '');
  maximized.value = true;
}

function onPopState(): void {
  maximized.value = readMax();
}

function goHome(): void {
  navigate({ view: 'home' });
}

const state = computed(() => scoreState.state);
const clock = computed(() => {
  const current = state.value;
  if (!current) return { text: '60:00', overtime: false, warning: false };
  return clockOf(current, now.value);
});

function onPoint(side: SideId): void {
  addPoint(side);
}

function onUndo(side: SideId): void {
  undoPoint(side);
}

function onXp(side: SideId, delta: number): void {
  adjustXp(side, delta);
}

function onContinue(): void {
  continueMatch();
}

function onRestart(): void {
  restartMatch();
  now.value = Date.now();
}

/* ──────────────────────── 生命周期 ──────────────────────── */

onMounted(() => {
  /* 刷新即退出最大化：浏览器可能保留 history.state，这里强制清掉 */
  if (readMax()) {
    const prev = { ...(history.state as Record<string, unknown>) };
    delete prev[MAX_KEY];
    history.replaceState(
      Object.keys(prev).length ? prev : null,
      '',
      location.href
    );
  }
  maximized.value = false;

  initScoreStore();
  now.value = Date.now();
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 1000);
  window.addEventListener('popstate', onPopState);
  window.scrollTo(0, 0);
});

onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker);
  ticker = null;
  window.removeEventListener('popstate', onPopState);
});
</script>

<template>
  <div class="score-shell" :class="{ 'is-max': maximized }">
    <header v-if="!maximized" class="score-topbar">
      <button type="button" class="st-home" title="返回首页" @click="goHome">
        <ArrowLeft :size="15" aria-hidden="true" />
        <span>首页</span>
      </button>
      <div class="st-title">
        <span class="st-eyebrow">Riftbound</span>
        <span class="st-name">记分工具</span>
      </div>
      <button type="button" class="st-btn" title="最大化（浏览器返回可退出）" @click="enterMax">
        <Maximize2 :size="14" aria-hidden="true" />
        <span class="st-btn-label">最大化</span>
      </button>
    </header>

    <main class="score-main">
      <template v-if="state">
        <ScoreSide
          side="b"
          :score="state.sides.b.score"
          :xp="state.sides.b.xp"
          :flipped="true"
          :clock-text="clock.text"
          :clock-overtime="clock.overtime"
          :clock-warning="clock.warning"
          @point="onPoint('b')"
          @undo="onUndo('b')"
          @xp="onXp('b', $event)"
        />
        <ScoreSide
          side="a"
          :score="state.sides.a.score"
          :xp="state.sides.a.xp"
          :flipped="false"
          :clock-text="clock.text"
          :clock-overtime="clock.overtime"
          :clock-warning="clock.warning"
          @point="onPoint('a')"
          @undo="onUndo('a')"
          @xp="onXp('a', $event)"
        />
      </template>
    </main>

    <ScoreDialog
      :open="scoreState.asking"
      :dismissable="false"
      title="继续上一场？"
      note="这台设备上存着上次的比分与计时。"
    >
      <div v-if="state" class="resume-summary">
        <div class="rs-score">
          <span>A 方</span>
          <strong>{{ state.sides.a.score }} : {{ state.sides.b.score }}</strong>
          <span>B 方</span>
        </div>
        <p class="rs-meta">
          整轮 {{ clock.text }} · XP {{ state.sides.a.xp }} / {{ state.sides.b.xp }}
        </p>
      </div>

      <template #footer>
        <button type="button" class="btn-ghost" data-action="restart" @click="onRestart">
          重新开始
        </button>
        <button type="button" class="btn-brand" data-action="continue" @click="onContinue">
          继续上一场
        </button>
      </template>
    </ScoreDialog>
  </div>
</template>

<style scoped>
.score-shell {
  height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--color-page-bg);
}

/* ── 顶栏 ── */
.score-topbar {
  flex: 0 0 auto;
  min-height: 46px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 clamp(10px, 3vw, 22px);
  border-bottom: 1px solid var(--color-panel-border);
  background: var(--color-header-bg);
  backdrop-filter: blur(10px);
  z-index: 10;
}
.st-home {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 32px;
  padding: 0 4px;
  color: var(--color-text-muted);
  font-size: 12px;
}
.st-home:hover {
  color: var(--color-brand);
}
.st-title {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.st-eyebrow {
  font-family: Cinzel, Georgia, "Times New Roman", serif;
  font-size: 8px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--color-text-subtle);
}
.st-name {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--color-text-primary);
  white-space: nowrap;
}
.st-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid var(--color-card-border);
  border-radius: 8px;
  background: var(--color-card-bg);
  color: var(--color-text-muted);
  font-size: 11.5px;
  font-weight: 600;
}
.st-btn:hover {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}

/* ── 两侧平分 ── */
.score-main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.score-main > :first-child {
  border-bottom: 1px solid var(--color-panel-border);
}

/* ── 刷新后的询问 ── */
.resume-summary {
  padding: 12px 0 2px;
  border-top: 1px solid var(--color-panel-border);
  border-bottom: 1px solid var(--color-panel-border);
  text-align: center;
}
.rs-score {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 12px;
}
.rs-score span {
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--color-text-subtle);
}
.rs-score strong {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 30px;
  font-weight: 900;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}
.rs-meta {
  margin-top: 5px;
  padding-bottom: 10px;
  font-size: 11px;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 400px) {
  .st-eyebrow,
  .st-btn-label {
    display: none;
  }
}
</style>
