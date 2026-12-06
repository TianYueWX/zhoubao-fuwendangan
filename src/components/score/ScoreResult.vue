<script setup lang="ts">
/**
 * ScoreResult.vue · 整场结束后的记录页
 *
 * 结束整场时 store 已经把记录写进本机历史并清空当前场；
 * 这里只是把刚结束的那一场按记录单的样式展示出来。
 */
import { computed } from 'vue';
import ScoreGameList from './ScoreGameList.vue';
import {
  formatDuration,
  matchElapsedMs,
  matchWins,
  winnerLabel
} from '@/tools/score/model';
import type { MatchState } from '@/tools/score/types';

const props = defineProps<{ match: MatchState }>();
const emit = defineEmits<{
  (e: 'new-match'): void;
  (e: 'open-history'): void;
}>();

const wins = computed(() => matchWins(props.match));
const winner = computed(() => props.match.winner ?? 'draw');
const legendA = computed(() => props.match.config.legends.a || '玩家 A');
const legendB = computed(() => props.match.config.legends.b || '玩家 B');
const elapsed = computed(() =>
  formatDuration(matchElapsedMs(props.match, props.match.endedAt ?? Date.now()))
);
</script>

<template>
  <div class="score-result">
    <div class="result-sheet">
      <span class="result-eyebrow">Match Record · 1v1 BO3</span>
      <h1 class="result-title">
        {{ winner === 'draw' ? '平局收场' : `${winnerLabel(winner)}胜` }}
      </h1>
      <div class="result-score" :class="{ draw: winner === 'draw' }">
        {{ wins.a }} <span>:</span> {{ wins.b }}
      </div>
      <p class="result-legends">
        <span>A · {{ legendA }}</span>
        <span class="result-vs">vs</span>
        <span>B · {{ legendB }}</span>
      </p>
      <p class="result-meta">
        总用时 {{ elapsed }} · {{ match.games.length }} 局 · 目标分
        {{ match.config.targetScore }} · 整轮 {{ match.config.roundMinutes }} 分钟
      </p>

      <div class="result-games">
        <ScoreGameList :games="match.games" :now="match.endedAt ?? Date.now()" />
      </div>

      <div class="result-actions">
        <button type="button" class="btn-brand result-primary" @click="emit('new-match')">
          再来一场
        </button>
        <button type="button" class="btn-ghost result-secondary" @click="emit('open-history')">
          查看本机记录
        </button>
      </div>
      <p class="result-note">
        本场已存入这台设备的记录。工具不联网，清空浏览器数据会连记录一起丢失。
      </p>
    </div>
  </div>
</template>

<style scoped>
.score-result {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: clamp(20px, 5vh, 52px) 20px 36px;
}
.result-sheet {
  padding: clamp(24px, 4vw, 42px);
  border: 1px solid var(--color-card-border);
  border-radius: 16px;
  background: linear-gradient(180deg, rgba(251, 249, 243, 0.98), rgba(247, 244, 236, 0.92));
  box-shadow: 0 26px 60px -46px var(--color-shadow);
  text-align: center;
}
.result-eyebrow {
  display: block;
  margin-bottom: 8px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--color-brand);
}
.result-title {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: clamp(30px, 5vw, 44px);
  font-weight: 900;
  line-height: 1.2;
  color: var(--color-text-primary);
}
.result-score {
  margin-top: 8px;
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: clamp(52px, 9vw, 76px);
  font-weight: 900;
  line-height: 1;
  letter-spacing: 0.06em;
  color: var(--color-brand);
  font-variant-numeric: tabular-nums;
}
.result-score span {
  color: var(--color-text-subtle);
  font-weight: 500;
  font-size: 0.55em;
  vertical-align: 0.1em;
  margin: 0 0.08em;
}
.result-score.draw {
  color: var(--color-text-muted);
}
.result-legends {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  flex-wrap: wrap;
  margin-top: 12px;
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 14px;
  font-weight: 700;
  color: var(--color-text-muted);
}
.result-vs {
  font-family: system-ui, sans-serif;
  font-size: 10px;
  font-weight: 500;
  color: var(--color-text-subtle);
  text-transform: uppercase;
}
.result-meta {
  margin-top: 7px;
  font-size: 11px;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
}
.result-games {
  margin-top: 22px;
  padding: 4px 16px;
  border-top: 1px solid var(--color-panel-border);
  border-bottom: 1px solid var(--color-panel-border);
  text-align: left;
  background: rgba(255, 255, 255, 0.24);
}
.result-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 24px;
}
.result-primary,
.result-secondary {
  min-height: 44px;
  padding: 0 24px;
  font-size: 14px;
  font-weight: 700;
}
.result-primary {
  border-radius: 10px;
}
.result-secondary {
  border-radius: 10px;
}
.result-note {
  margin-top: 14px;
  font-size: 10.5px;
  line-height: 1.7;
  color: var(--color-text-subtle);
}
</style>
