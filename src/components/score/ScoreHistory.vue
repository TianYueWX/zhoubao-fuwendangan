<script setup lang="ts">
/**
 * ScoreHistory.vue · 本机对局记录
 *
 * 只读回看 + 单场删除/清空。没有导出（按用户要求去掉）。
 * 记录只在本机，页面里明确写出这一点，避免误以为已经上传。
 */
import { computed } from 'vue';
import { History, Trash2 } from '@lucide/vue';
import ScoreGameList from './ScoreGameList.vue';
import {
  formatDateTime,
  formatDuration,
  matchElapsedMs,
  matchWins,
  winnerLabel
} from '@/tools/score/model';
import type { SavedMatch, SideId } from '@/tools/score/types';

const props = defineProps<{ history: readonly SavedMatch[] }>();
const emit = defineEmits<{
  (e: 'delete', matchId: string): void;
  (e: 'clear'): void;
}>();

const count = computed(() => props.history.length);

function sideName(row: SavedMatch, side: SideId): string {
  const legend = row.match.config.legends[side];
  return legend ? `${side.toUpperCase()} · ${legend}` : `${side.toUpperCase()} 方`;
}

function scoreOf(row: SavedMatch): string {
  const wins = matchWins(row.match);
  return `${wins.a} : ${wins.b}`;
}

function resultOf(row: SavedMatch): string {
  const winner = row.match.winner ?? 'draw';
  return winner === 'draw' ? '平局' : `${winnerLabel(winner)}胜`;
}

function askDelete(row: SavedMatch): void {
  if (!window.confirm(`删除 ${formatDateTime(row.savedAt)} 的这场记录？此操作不可撤销。`)) return;
  emit('delete', row.match.id);
}

function askClear(): void {
  if (!count.value) return;
  if (!window.confirm(`清空全部 ${count.value} 场本机记录？此操作不可撤销。`)) return;
  emit('clear');
}
</script>

<template>
  <div class="score-history">
    <div class="hist-toolbar">
      <span>
        共 <b>{{ count }}</b> 场 · 只存这台设备
      </span>
      <button v-if="count" type="button" class="hist-clear" @click="askClear">清空记录</button>
    </div>

    <div v-if="!count" class="hist-empty">
      <History :size="30" aria-hidden="true" />
      <p>还没有已完成的整场记录。</p>
      <p class="hist-empty-sub">对局结束后选「结束整场」，记录就会出现在这里。</p>
    </div>

    <div v-else class="hist-list">
      <article
        v-for="row in history"
        :key="row.match.id"
        class="hist-card"
        :data-match-id="row.match.id"
      >
        <header class="hist-head">
          <div class="min-w-0">
            <span class="hist-date">{{ formatDateTime(row.savedAt) }}</span>
            <h3>
              <span class="hist-result">{{ resultOf(row) }}</span>
              <span class="hist-score">{{ scoreOf(row) }}</span>
            </h3>
            <p class="hist-legends">
              {{ sideName(row, 'a') }}
              <span class="hist-vs">vs</span>
              {{ sideName(row, 'b') }}
            </p>
          </div>
          <button
            type="button"
            class="hist-del"
            title="删除这场记录"
            aria-label="删除这场记录"
            @click="askDelete(row)"
          >
            <Trash2 :size="15" aria-hidden="true" />
          </button>
        </header>

        <p class="hist-meta">
          总用时 {{ formatDuration(matchElapsedMs(row.match, row.match.endedAt ?? row.savedAt)) }}
          · {{ row.match.games.length }} 局
          · 目标分 {{ row.match.config.targetScore }}
          · 整轮 {{ row.match.config.roundMinutes }} 分钟
        </p>

        <ScoreGameList :games="row.match.games" :now="row.match.endedAt ?? row.savedAt" />
      </article>
    </div>
  </div>
</template>

<style scoped>
.score-history {
  padding-bottom: 28px;
}
.hist-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--color-panel-border);
  font-size: 11.5px;
  color: var(--color-text-subtle);
}
.hist-toolbar b {
  color: var(--color-text-primary);
  font-size: 13px;
}
.hist-clear {
  padding: 5px 12px;
  border: 1px solid var(--color-panel-border);
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-subtle);
  font-size: 11px;
}
.hist-clear:hover {
  border-color: var(--color-brand);
  color: var(--color-brand);
}
.hist-empty {
  padding: 46px 12px;
  text-align: center;
  color: var(--color-text-subtle);
}
.hist-empty svg {
  display: inline-block;
  margin-bottom: 10px;
  opacity: 0.5;
}
.hist-empty p {
  font-size: 12.5px;
}
.hist-empty-sub {
  margin-top: 4px;
  font-size: 11px !important;
  opacity: 0.8;
}
.hist-card {
  padding: 16px 0;
  border-bottom: 1px solid var(--color-panel-border);
}
.hist-card:last-child {
  border-bottom: none;
}
.hist-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.hist-date {
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
}
.hist-head h3 {
  display: flex;
  align-items: baseline;
  gap: 9px;
  margin-top: 2px;
}
.hist-result {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 18px;
  font-weight: 800;
  color: var(--color-text-primary);
}
.hist-score {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 17px;
  font-weight: 800;
  color: var(--color-brand);
  font-variant-numeric: tabular-nums;
}
.hist-legends {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hist-vs {
  margin: 0 4px;
  color: var(--color-text-subtle);
  font-size: 10px;
}
.hist-del {
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 1px solid var(--color-panel-border);
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-subtle);
}
.hist-del:hover {
  border-color: var(--color-brand);
  color: var(--color-brand);
  background: var(--color-brand-soft);
}
.hist-meta {
  margin-top: 4px;
  font-size: 10.5px;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
}
</style>
