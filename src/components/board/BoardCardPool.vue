<script setup lang="ts">
/**
 * BoardCardPool.vue · 白板右侧卡池
 *
 * 与结算链卡池的区别：
 *   - 不拖拽，点一下就插到画布中心（白板是自由摆放，拖拽反而碍事）
 *   - 全量卡池（含传奇/战场/符文），不做平卡过滤
 *   - 缩略图直接走 CDN，显示优先；画布里的正图才进 SW 缓存
 */
import { computed, ref, watch } from 'vue';
import { Search, X } from '@lucide/vue';
import type { BoardCardItem } from '@/tools/board/pool';
import { searchBoardPool } from '@/tools/board/pool';

const PAGE_SIZE = 42;

const props = defineProps<{
  pool: readonly BoardCardItem[];
  status: 'loading' | 'ready' | 'failed';
}>();

const emit = defineEmits<{
  insert: [item: BoardCardItem];
  close: [];
}>();

const keyword = ref('');
const visibleCount = ref(PAGE_SIZE);
const broken = ref<Set<string>>(new Set());

const filtered = computed(() => searchBoardPool(props.pool, keyword.value));
const visible = computed(() => filtered.value.slice(0, visibleCount.value));

watch(keyword, () => {
  visibleCount.value = PAGE_SIZE;
});

function thumb(item: BoardCardItem): string {
  if (!item.image || broken.value.has(item.id)) return '';
  // 列表缩略图优先用 EN 印本的 240px 缩放图；跨源 <img> 不需要 CORS，
  // 也避免几十张 350KB 原图同时挤进 service worker 的 fetch 队列。
  return item.thumbImage || item.image;
}

function onImageError(item: BoardCardItem): void {
  const next = new Set(broken.value);
  next.add(item.id);
  broken.value = next;
}

function meta(item: BoardCardItem): string {
  const bits = [item.id, item.rarity].filter(Boolean);
  if (item.energy > 0) bits.push(`${item.energy} 费`);
  return bits.join(' · ');
}
</script>

<template>
  <aside class="bp-panel" aria-label="白板卡池">
    <header class="bp-head">
      <div class="bp-title">
        <strong>卡池</strong>
        <span class="bp-count tabular-nums">{{ filtered.length }}</span>
      </div>
      <button class="bp-close" type="button" title="收起卡池" @click="emit('close')">
        <X :size="16" aria-hidden="true" />
      </button>
    </header>

    <label class="bp-search">
      <Search :size="14" aria-hidden="true" />
      <input
        v-model="keyword"
        type="search"
        placeholder="搜索卡名 / 编号 / 地区…"
        aria-label="搜索卡牌"
      />
    </label>

    <p v-if="status === 'loading'" class="bp-state">卡表载入中…</p>
    <p v-else-if="status === 'failed'" class="bp-state error">
      内置卡表加载失败。可先在「数据管理」页载入卡表。
    </p>
    <p v-else-if="filtered.length === 0" class="bp-state">没有匹配的卡牌</p>

    <div v-else class="bp-list">
      <button
        v-for="item in visible"
        :key="item.id"
        type="button"
        class="bp-item"
        :title="`加入白板：${item.name}`"
        @click="emit('insert', item)"
      >
        <span class="bp-thumb">
          <img
            v-if="thumb(item)"
            :src="thumb(item)"
            :alt="item.name"
            loading="lazy"
            @error="onImageError(item)"
          />
          <span v-else class="bp-thumb-empty">{{ item.name.slice(0, 1) }}</span>
        </span>
        <span class="bp-info">
          <span class="bp-name">{{ item.name }}</span>
          <span class="bp-meta">{{ meta(item) }}</span>
        </span>
        <span class="bp-plus" aria-hidden="true">＋</span>
      </button>
    </div>

    <footer v-if="filtered.length > visibleCount" class="bp-more">
      <button type="button" @click="visibleCount += PAGE_SIZE">
        继续加载（{{ visibleCount }} / {{ filtered.length }}）
      </button>
    </footer>
    <p v-else-if="filtered.length > 0" class="bp-tip">
      点卡牌即可插入画布，可自由拖动、缩放、连线。
    </p>
  </aside>
</template>

<style scoped>
.bp-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  border-left: 1px solid var(--color-panel-border);
  background: var(--color-panel-bg);
  backdrop-filter: blur(6px);
}
.bp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px 8px;
}
.bp-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 0.9375rem;
}
.bp-count {
  font-size: 0.8125rem;
  color: var(--color-text-subtle);
}
.bp-close {
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  color: var(--color-text-muted);
}
.bp-close:hover {
  background: var(--color-brand-soft);
  color: var(--color-brand);
}
.bp-search {
  margin: 0 10px 8px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border: 1px solid var(--color-panel-border);
  border-radius: 7px;
  background: var(--color-card-bg);
  color: var(--color-text-subtle);
}
.bp-search:focus-within {
  border-color: var(--color-brand-faint);
}
.bp-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 0.875rem;
}
.bp-state {
  padding: 18px 14px;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: var(--color-text-subtle);
  text-align: center;
}
.bp-state.error {
  color: var(--color-brand);
}
.bp-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 8px 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.bp-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 5px 6px;
  border: 1px solid transparent;
  border-radius: 8px;
  text-align: left;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.bp-item:hover {
  background: var(--color-card-bg);
  border-color: var(--color-panel-border);
}
.bp-thumb {
  flex: none;
  width: 40px;
  height: 56px;
  border-radius: 5px;
  overflow: hidden;
  background: var(--color-map-ramp-1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.bp-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.bp-thumb-empty {
  font-size: 0.875rem;
  color: var(--color-text-subtle);
}
.bp-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.bp-name {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bp-meta {
  font-size: 0.75rem;
  color: var(--color-text-subtle);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bp-plus {
  margin-left: auto;
  flex: none;
  color: var(--color-text-subtle);
  font-size: 1rem;
}
.bp-item:hover .bp-plus {
  color: var(--color-brand);
}
.bp-more {
  padding: 8px 10px;
  border-top: 1px solid var(--color-split-line);
}
.bp-more button {
  width: 100%;
  padding: 6px;
  border: 1px solid var(--color-panel-border);
  border-radius: 7px;
  font-size: 0.8125rem;
  color: var(--color-text-muted);
}
.bp-more button:hover {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}
.bp-tip {
  margin: 0;
  padding: 8px 12px;
  border-top: 1px solid var(--color-split-line);
  font-size: 0.75rem;
  line-height: 1.5;
  color: var(--color-text-subtle);
}

@media (max-width: 860px) {
  .bp-panel {
    position: absolute;
    inset: 0 0 0 auto;
    width: min(86vw, 300px);
    z-index: 30;
    box-shadow: -10px 0 24px rgba(60, 50, 30, 0.14);
  }
}
</style>
