<script setup lang="ts">
/**
 * ScoreBoardView.vue · 记分工具(小工具)
 *
 * 两人共用一部手机，上下分屏；上方玩家那一半旋转 180°。
 * 准备页收集传奇/先手/目标分/整轮时长，对局页手动记分、切回合、结束本局/整场。
 *
 * 数据只在本机：当前场与历史都落在 localStorage，刷新可继续。
 * 不做规则判定、不联网、不导出。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ArrowLeft, Flag, History } from '@lucide/vue';
import Drawer from '@/components/Drawer.vue';
import ScoreCenter from '@/components/score/ScoreCenter.vue';
import ScoreDialog from '@/components/score/ScoreDialog.vue';
import ScoreHistory from '@/components/score/ScoreHistory.vue';
import ScoreResult from '@/components/score/ScoreResult.vue';
import ScoreSetup from '@/components/score/ScoreSetup.vue';
import ScoreSide from '@/components/score/ScoreSide.vue';
import { navigate } from '@/router/hash';
import {
  END_TYPE_LABELS,
  canStartNextGame,
  currentGame,
  formatCountdown,
  formatOvertime,
  matchIsDecided,
  matchRemainingMs,
  matchWins,
  otherSide,
  suggestedWinner
} from '@/tools/score/model';
import {
  abandonMatch,
  addScore,
  adjustResource,
  clearSavedHistory,
  deleteSaved,
  endGame,
  endMatch,
  initScoreStore,
  nextRound,
  scoreState,
  startMatch,
  startNextGame,
  undoScore
} from '@/tools/score/store';
import type {
  GameEndType,
  MatchState,
  MatchWinner,
  NewMatchInput,
  ResourceKey,
  ScoreSource,
  SideId
} from '@/tools/score/types';

/* 只读测试钩子：与积分榜同一套路，不新增任何能力 */
if (typeof window !== 'undefined') {
  (window as unknown as { __scoreStore?: unknown }).__scoreStore = scoreState;
}

const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;

const drawerOpen = ref(false);
const endGameOpen = ref(false);
const endGameWinner = ref<MatchWinner>('a');
const endGameType = ref<GameEndType>('score');
const nextGameOpen = ref(false);
const nextGameFirst = ref<SideId | null>(null);
const endMatchOpen = ref(false);
const endMatchWinner = ref<MatchWinner>('a');
const result = ref<MatchState | null>(null);

const match = computed(() => scoreState.match);
const game = computed(() => (match.value ? currentGame(match.value) : null));
const gameNo = computed(() => (match.value ? match.value.games.length : 0));
const wins = computed(() => (match.value ? matchWins(match.value) : { a: 0, b: 0 }));
const canNext = computed(() => (match.value ? canStartNextGame(match.value) : false));
const decided = computed(() => (match.value ? matchIsDecided(match.value) : false));

const clock = computed(() => {
  if (!match.value) return { text: '00:00', overtime: false, warning: false };
  const remaining = matchRemainingMs(match.value, now.value);
  if (remaining < 0) {
    return { text: formatOvertime(-remaining), overtime: true, warning: false };
  }
  return {
    text: formatCountdown(remaining),
    overtime: false,
    warning: remaining <= 5 * 60_000
  };
});

const sideUndo = computed<Record<SideId, boolean>>(() => {
  const current = game.value;
  if (!current || current.result) return { a: false, b: false };
  return {
    a: current.events.some((event) => event.side === 'a'),
    b: current.events.some((event) => event.side === 'b')
  };
});

const lastGameLoser = computed<SideId | null>(() => {
  const current = game.value;
  if (!current?.result || current.result.winner === 'draw') return null;
  return otherSide(current.result.winner);
});

const GAME_END_TYPES: readonly GameEndType[] = ['score', 'concede', 'penalty', 'other'];

function legendOf(side: SideId): string {
  return match.value?.config.legends[side] || `玩家 ${side.toUpperCase()}`;
}

function shortLegendOf(side: SideId): string {
  return match.value?.config.legends[side] || `${side.toUpperCase()} 方`;
}

/* ──────────────────────── 生命周期 ──────────────────────── */

onMounted(() => {
  initScoreStore();
  now.value = Date.now();
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 1000);
  window.scrollTo(0, 0);
});

onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker);
  ticker = null;
});

/* ──────────────────────── 操作 ──────────────────────── */

function onStart(input: NewMatchInput): void {
  result.value = null;
  startMatch(input);
}

function onScore(side: SideId, source: ScoreSource): void {
  addScore(side, source);
}

function onUndo(side: SideId): void {
  undoScore(side);
}

function onResource(side: SideId, key: ResourceKey, delta: number): void {
  adjustResource(side, key, delta);
}

function onNextRound(): void {
  nextRound();
}

function openEndGame(): void {
  const current = game.value;
  if (!current || current.result) return;
  const a = current.sides.a.score;
  const b = current.sides.b.score;
  endGameWinner.value = a > b ? 'a' : b > a ? 'b' : 'draw';
  endGameType.value = 'score';
  endGameOpen.value = true;
}

function pickGameWinner(winner: MatchWinner): void {
  endGameWinner.value = winner;
  if (winner === 'draw') endGameType.value = 'draw';
  else if (endGameType.value === 'draw') endGameType.value = 'score';
}

function confirmEndGame(): void {
  endGame(endGameWinner.value, endGameType.value);
  endGameOpen.value = false;
}

function openNextGame(): void {
  nextGameFirst.value = null;
  nextGameOpen.value = true;
}

function confirmNextGame(): void {
  if (!nextGameFirst.value) return;
  startNextGame(nextGameFirst.value);
  nextGameOpen.value = false;
}

function openEndMatch(): void {
  if (!match.value) return;
  endGameOpen.value = false;
  nextGameOpen.value = false;
  endMatchWinner.value = suggestedWinner(match.value);
  endMatchOpen.value = true;
}

function confirmEndMatch(): void {
  const ended = endMatch(endMatchWinner.value);
  endMatchOpen.value = false;
  if (ended) result.value = ended;
}

function onAbandon(): void {
  if (!match.value) return;
  if (!window.confirm('放弃当前整场？本场不会进入本机记录。')) return;
  abandonMatch();
  endMatchOpen.value = false;
  result.value = null;
}

function onNewMatch(): void {
  result.value = null;
}

function onDeleteSaved(matchId: string): void {
  deleteSaved(matchId);
}

function onClearHistory(): void {
  clearSavedHistory();
}

function goHome(): void {
  if (match.value && !window.confirm('离开记分工具？当前对局会自动保存在本机，下次进入可继续。')) {
    return;
  }
  navigate({ view: 'home' });
}
</script>

<template>
  <div class="score-shell" :class="{ 'is-play': !!match }">
    <header class="score-topbar">
      <button type="button" class="st-home" title="返回首页" @click="goHome">
        <ArrowLeft :size="15" aria-hidden="true" />
        <span>首页</span>
      </button>
      <div class="st-title">
        <span class="st-eyebrow">Riftbound</span>
        <span class="st-name">记分工具</span>
      </div>
      <div class="st-actions">
        <span v-if="match" class="st-game">第 {{ gameNo }} 局</span>
        <button type="button" class="st-btn" title="本机对局记录" @click="drawerOpen = true">
          <History :size="14" aria-hidden="true" />
          <span class="st-btn-label">记录</span>
        </button>
        <button
          v-if="match"
          type="button"
          class="st-btn st-end"
          title="结束整场"
          @click="openEndMatch"
        >
          <Flag :size="14" aria-hidden="true" />
          <span class="st-btn-label">结束</span>
        </button>
      </div>
    </header>

    <main class="score-main" :class="{ 'is-play': !!match }">
      <ScoreResult
        v-if="result"
        :match="result"
        @new-match="onNewMatch"
        @open-history="drawerOpen = true"
      />

      <ScoreSetup
        v-else-if="!match"
        :history-count="scoreState.history.length"
        @start="onStart"
        @open-history="drawerOpen = true"
      />

      <div v-else-if="match && game" class="score-table">
        <ScoreSide
          side="b"
          :legend="legendOf('b')"
          :game="game"
          :wins="wins.b"
          :target-score="match.config.targetScore"
          :flipped="true"
          :clock-text="clock.text"
          :clock-overtime="clock.overtime"
          :clock-warning="clock.warning"
          :disabled="!!game.result"
          @score="onScore('b', $event)"
          @undo="onUndo('b')"
          @resource="(key, delta) => onResource('b', key, delta)"
        />

        <ScoreCenter
          :game="game"
          :game-no="gameNo"
          :wins="wins"
          :can-next-game="canNext"
          @next-round="onNextRound"
          @end-game="openEndGame"
          @next-game="openNextGame"
          @end-match="openEndMatch"
        />

        <ScoreSide
          side="a"
          :legend="legendOf('a')"
          :game="game"
          :wins="wins.a"
          :target-score="match.config.targetScore"
          :flipped="false"
          :clock-text="clock.text"
          :clock-overtime="clock.overtime"
          :clock-warning="clock.warning"
          :disabled="!!game.result"
          @score="onScore('a', $event)"
          @undo="onUndo('a')"
          @resource="(key, delta) => onResource('a', key, delta)"
        />
      </div>
    </main>

    <Drawer v-model:open="drawerOpen" title="本机记录">
      <ScoreHistory
        :history="scoreState.history"
        @delete="onDeleteSaved"
        @clear="onClearHistory"
      />
    </Drawer>

    <ScoreDialog
      :open="endGameOpen"
      title="结束本局"
      note="工具不自动判胜；胜者与结束方式由你手动确认。"
    >
      <template v-if="game">
        <div class="dlg-field">本局胜者</div>
        <div class="pick-row">
          <button
            type="button"
            class="pick-option"
            :class="{ active: endGameWinner === 'a' }"
            @click="pickGameWinner('a')"
          >
            <b>A 方</b>
            <small>{{ shortLegendOf('a') }}</small>
          </button>
          <button
            type="button"
            class="pick-option"
            :class="{ active: endGameWinner === 'b' }"
            @click="pickGameWinner('b')"
          >
            <b>B 方</b>
            <small>{{ shortLegendOf('b') }}</small>
          </button>
          <button
            type="button"
            class="pick-option"
            :class="{ active: endGameWinner === 'draw' }"
            @click="pickGameWinner('draw')"
          >
            <b>平局</b>
            <small>本局不计胜局</small>
          </button>
        </div>

        <template v-if="endGameWinner !== 'draw'">
          <div class="dlg-field">结束方式</div>
          <div class="pick-row pick-row-wrap">
            <button
              v-for="type in GAME_END_TYPES"
              :key="type"
              type="button"
              class="pick-chip"
              :class="{ active: endGameType === type }"
              @click="endGameType = type"
            >
              {{ END_TYPE_LABELS[type] }}
            </button>
          </div>
        </template>

        <p class="dlg-hint">
          当前比分 <b>{{ game.sides.a.score }} : {{ game.sides.b.score }}</b>
          · 第 {{ game.round }} 回合
        </p>
      </template>

      <template #footer>
        <button type="button" class="btn-ghost" @click="endGameOpen = false">取消</button>
        <button type="button" class="btn-brand" @click="confirmEndGame">确认结束本局</button>
      </template>
    </ScoreDialog>

    <ScoreDialog
      :open="nextGameOpen"
      title="开始下一局"
      note="新一局比分、XP、法力、符能全部归零；整轮计时继续走。"
    >
      <div class="dlg-field">本局先手</div>
      <div class="pick-row">
        <button
          type="button"
          class="pick-option"
          :class="{ active: nextGameFirst === 'a' }"
          @click="nextGameFirst = 'a'"
        >
          <b>A 方先手</b>
          <small>{{ shortLegendOf('a') }}</small>
        </button>
        <button
          type="button"
          class="pick-option"
          :class="{ active: nextGameFirst === 'b' }"
          @click="nextGameFirst = 'b'"
        >
          <b>B 方先手</b>
          <small>{{ shortLegendOf('b') }}</small>
        </button>
      </div>

      <p class="dlg-hint">
        <template v-if="lastGameLoser">
          规则建议：上一局败方（{{ lastGameLoser.toUpperCase() }} 方）选择先手。
          <button type="button" class="dlg-link" @click="nextGameFirst = lastGameLoser">
            按建议选择
          </button>
        </template>
        <template v-else>上一局为平局；先手由双方商定后手动选择。</template>
      </p>

      <template #footer>
        <button type="button" class="btn-ghost" @click="nextGameOpen = false">取消</button>
        <button
          type="button"
          class="btn-brand"
          :disabled="!nextGameFirst"
          @click="confirmNextGame"
        >
          开始第 {{ gameNo + 1 }} 局
        </button>
      </template>
    </ScoreDialog>

    <ScoreDialog
      :open="endMatchOpen"
      title="结束整场"
      note="确认后本场进入本机记录，当前计分板清空。整场胜者由你手动选择。"
    >
      <div class="match-summary">
        <div>
          <span>BO3 胜局</span>
          <strong>{{ wins.a }} : {{ wins.b }}</strong>
        </div>
        <div>
          <span>已完成</span>
          <strong>{{ gameNo }} 局</strong>
        </div>
        <div>
          <span>整轮用时</span>
          <strong>{{ clock.text }}</strong>
        </div>
      </div>

      <div class="dlg-field">整场胜者</div>
      <div class="pick-row">
        <button
          type="button"
          class="pick-option"
          :class="{ active: endMatchWinner === 'a' }"
          @click="endMatchWinner = 'a'"
        >
          <b>A 方</b>
          <small>{{ shortLegendOf('a') }}</small>
        </button>
        <button
          type="button"
          class="pick-option"
          :class="{ active: endMatchWinner === 'b' }"
          @click="endMatchWinner = 'b'"
        >
          <b>B 方</b>
          <small>{{ shortLegendOf('b') }}</small>
        </button>
        <button
          type="button"
          class="pick-option"
          :class="{ active: endMatchWinner === 'draw' }"
          @click="endMatchWinner = 'draw'"
        >
          <b>平局</b>
          <small>整场不计胜者</small>
        </button>
      </div>

      <p v-if="!decided" class="dlg-hint warn">
        当前还没打满 BO3 或出现两胜；如因认输/判罚提前结束，请确认胜者无误。
      </p>

      <button type="button" class="dlg-discard" @click="onAbandon">放弃本场，不记录</button>

      <template #footer>
        <button type="button" class="btn-ghost" @click="endMatchOpen = false">取消</button>
        <button type="button" class="btn-brand" @click="confirmEndMatch">确认结束整场</button>
      </template>
    </ScoreDialog>
  </div>
</template>

<style scoped>
.score-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--color-page-bg);
}
.score-shell.is-play {
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
}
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
.st-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.st-game {
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--color-text-subtle);
  padding: 0 7px;
  border: 1px solid var(--color-panel-border);
  border-radius: 999px;
  line-height: 1.8;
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
.st-btn.st-end {
  color: var(--color-brand);
  border-color: var(--color-brand-faint);
}
.score-main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.score-main.is-play {
  overflow: hidden;
}
.score-table {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.score-table > :first-child {
  border-bottom: none;
}

/* ── 弹层内容 ── */
.dlg-field {
  margin: 16px 0 7px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--color-text-subtle);
}
.dlg-field:first-child {
  margin-top: 0;
}
.pick-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.pick-row-wrap {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.pick-option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-height: 54px;
  padding: 8px 11px;
  border: 1px solid var(--color-panel-border);
  border-radius: 9px;
  background: var(--color-card-bg);
  text-align: left;
  color: var(--color-text-muted);
  transition: all 150ms;
}
.pick-option b {
  font-size: 13px;
  color: var(--color-text-primary);
}
.pick-option small {
  font-size: 10px;
  color: var(--color-text-subtle);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.pick-option:hover {
  border-color: var(--color-brand-faint);
}
.pick-option.active {
  border-color: var(--color-brand);
  background: var(--color-brand-soft);
}
.pick-option.active b {
  color: var(--color-brand);
}
.pick-chip {
  min-height: 34px;
  padding: 0 8px;
  border: 1px solid var(--color-panel-border);
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 11.5px;
  font-weight: 600;
}
.pick-chip:hover {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}
.pick-chip.active {
  border-color: var(--color-brand);
  background: var(--color-brand);
  color: var(--color-brand-ink);
}
.dlg-hint {
  margin-top: 13px;
  font-size: 11.5px;
  line-height: 1.75;
  color: var(--color-text-subtle);
}
.dlg-hint b {
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}
.dlg-hint.warn {
  padding: 8px 10px;
  border-left: 2px solid var(--color-accent);
  background: rgba(197, 155, 70, 0.09);
  color: var(--color-text-muted);
}
.dlg-link {
  display: inline;
  margin-left: 5px;
  color: var(--color-brand);
  font-size: 11px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.match-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 10px 0 4px;
  border-top: 1px solid var(--color-panel-border);
  border-bottom: 1px solid var(--color-panel-border);
}
.match-summary > div {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.match-summary span {
  font-size: 9.5px;
  letter-spacing: 0.08em;
  color: var(--color-text-subtle);
}
.match-summary strong {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 17px;
  font-weight: 800;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}
.dlg-discard {
  margin-top: 16px;
  padding: 0;
  color: var(--color-text-subtle);
  font-size: 11px;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.dlg-discard:hover {
  color: var(--color-brand);
}
@media (max-width: 400px) {
  .st-eyebrow,
  .st-btn-label {
    display: none;
  }
  .pick-row-wrap {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
