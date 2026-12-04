<script setup lang="ts">
/**
 * BoardView.vue · 白板（自由画布）
 *
 * 版式：顶部一条自管工具栏 + 左侧（实际为右侧）卡池 + 中间 Excalidraw。
 * 不沿用站点页头/页脚，是为了把整块视口让给画布；返回工具台放在工具栏里。
 *
 * 数据流：
 *   localStorage 盘位索引 → 当前盘位的 serializeAsJSON 字符串 → React 岛
 *   画布 onChange → 700ms 防抖 → 写回当前盘位
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  ArrowLeft,
  PanelRight,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
} from '@lucide/vue';
import { navigate } from '@/router/hash';
import { store } from '@/store/analysis';
import { buildCardCatalog } from '@/utils/dataParser';
import { enableCardImageCache } from '@/components/carddex/imageCache';
import BoardCanvasHost from '@/components/board/BoardCanvasHost.vue';
import BoardCardPool from '@/components/board/BoardCardPool.vue';
import { buildBoardPool, type BoardCardItem } from '@/tools/board/pool';
import {
  createBoardInIndex,
  loadBoardIndex,
  nextDefaultTitle,
  readBoardDoc,
  removeBoardDoc,
  renameBoard,
  saveBoardIndex,
  touchBoard,
  writeBoardDoc,
} from '@/tools/board/storage';
import { takeBoardInbox, type BoardCardRef } from '@/tools/board/inbox';

const isFileMode = window.location.protocol === 'file:';

const index = ref(loadBoardIndex());
const activeId = computed(() => index.value.activeId);
const activeBoard = computed(
  () => index.value.boards.find((b) => b.id === activeId.value) ?? null,
);
const doc = ref<string | null>(readBoardDoc(activeId.value));
const proxyReady = ref(false);
const booted = ref(false);
const canvasReady = ref(false);
const poolOpen = ref(
  typeof window === 'undefined' ? true : window.matchMedia('(min-width: 861px)').matches,
);
const notice = ref('');
const canvasRef = ref<InstanceType<typeof BoardCanvasHost> | null>(null);

let cascade = 0;
let noticeTimer: number | null = null;

const catalog = computed(() => {
  if (!store.cardBase || !store.cardPrints) return null;
  return buildCardCatalog(store.cardBase, store.cardPrints);
});
const pool = computed<BoardCardItem[]>(() =>
  catalog.value ? buildBoardPool(catalog.value, store.cardPrints ?? []) : [],
);
const poolStatus = computed<'loading' | 'ready' | 'failed'>(() => {
  if (store.cardDataStatus === 'failed') return 'failed';
  return pool.value.length > 0 ? 'ready' : 'loading';
});
const savedAt = ref('');
const saveLabel = computed(() =>
  savedAt.value ? `已自动保存 · ${savedAt.value}` : '改动会自动保存',
);

function say(text: string): void {
  notice.value = text;
  if (noticeTimer !== null) window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    notice.value = '';
    noticeTimer = null;
  }, 2400);
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

onMounted(async () => {
  if (isFileMode) {
    booted.value = true;
    return;
  }
  proxyReady.value = await enableCardImageCache();
  booted.value = true;
});
onBeforeUnmount(() => {
  if (noticeTimer !== null) window.clearTimeout(noticeTimer);
});

/** 盘位切换/离开前，把画布当前场景落盘。 */
function saveNow(): void {
  if (!canvasRef.value || !activeBoard.value) return;
  const json = canvasRef.value.serialize();
  if (!json) return;
  const ts = writeBoardDoc(activeId.value, json);
  index.value = touchBoard(index.value, activeId.value, ts);
  savedAt.value = formatTime(ts);
}

function onCanvasSave(json: string, boardId: string): void {
  if (!activeBoard.value) return;
  // 盘位切换时旧画布的 onChange 可能晚一拍，落到它自己的盘位，别串盘。
  const ts = writeBoardDoc(boardId, json);
  if (boardId !== activeId.value) return;
  index.value = touchBoard(index.value, boardId, ts);
  savedAt.value = formatTime(ts);
}

function onCanvasReady(): void {
  canvasReady.value = true;
  canvasRef.value?.focus();
  void consumeInbox();
}

async function consumeInbox(): Promise<void> {
  const items = takeBoardInbox();
  if (items.length === 0) return;
  for (const refItem of items) {
    const full =
      pool.value.find((p) => p.id === refItem.cardNo) ?? minimalCard(refItem);
    await insertCard(full, true);
  }
  say(`已从卡牌页加入 ${items.length} 张卡`);
}

function minimalCard(refItem: BoardCardRef): BoardCardItem {
  return {
    id: refItem.cardNo,
    name: refItem.name,
    subtitle: '',
    energy: 0,
    rarity: '',
    category: '',
    colors: [],
    region: '',
    power: 0,
    championTag: '',
    image: refItem.image,
    thumbImage: refItem.image,
  };
}

async function insertCard(item: BoardCardItem, fromInbox = false): Promise<void> {
  if (!canvasRef.value) return;
  if (!item.image) {
    say(`「${item.name}」当前没有卡图`);
    return;
  }
  if (!fromInbox) say(`正在载入「${item.name}」…`);
  const host = canvasRef.value;
  const offset = (cascade % 8) * 28;
  cascade += 1;
  await host.insertCard(item, offset);
  if (!fromInbox) say(`已插入「${item.name}」`);
}

function insertNote(): void {
  canvasRef.value?.insertNote();
  say('已插入便签，双击即可编辑');
}

function switchBoard(event: Event): void {
  const id = (event.target as HTMLSelectElement).value;
  if (!id || id === activeId.value) return;
  saveNow();
  index.value = { ...index.value, activeId: id };
  saveBoardIndex(index.value);
  doc.value = readBoardDoc(id);
  canvasReady.value = false;
  cascade = 0;
  nextTick(() => canvasRef.value?.focus());
}

function newBoard(): void {
  saveNow();
  const created = createBoardInIndex(index.value, nextDefaultTitle(index.value));
  index.value = created.index;
  doc.value = null;
  canvasReady.value = false;
  cascade = 0;
  say(`已新建「${created.board.title}」`);
  nextTick(() => canvasRef.value?.focus());
}

function renameCurrent(): void {
  const board = activeBoard.value;
  if (!board) return;
  const title = window.prompt('重命名白板', board.title);
  if (title === null) return;
  index.value = renameBoard(index.value, board.id, title);
  say('已重命名');
}

function deleteCurrent(): void {
  const board = activeBoard.value;
  if (!board) return;
  if (index.value.boards.length <= 1) {
    say('至少保留一块白板');
    return;
  }
  if (!window.confirm(`删除「${board.title}」？画布内容会一并删除。`)) return;
  removeBoardDoc(board.id);
  const boards = index.value.boards.filter((b) => b.id !== board.id);
  index.value = { activeId: boards[0]!.id, boards };
  saveBoardIndex(index.value);
  doc.value = readBoardDoc(activeId.value);
  canvasReady.value = false;
  cascade = 0;
  say('已删除');
}

function goHome(): void {
  saveNow();
  navigate({ view: 'home' });
}
</script>

<template>
  <section v-if="!isFileMode" class="board-view">
    <header class="board-bar">
      <div class="board-left">
        <button class="board-back" type="button" title="返回工具台" @click="goHome">
          <ArrowLeft :size="15" aria-hidden="true" />
          <span class="hide-sm">工具台</span>
        </button>
        <span class="board-divider" aria-hidden="true"></span>
        <h1 class="board-title">
          白板 <small>BOARD</small>
        </h1>
        <select
          class="board-select"
          :value="activeId"
          aria-label="切换白板"
          @change="switchBoard"
        >
          <option v-for="b in index.boards" :key="b.id" :value="b.id">
            {{ b.title }}
          </option>
        </select>
        <button class="board-icon-btn" type="button" title="新建白板" @click="newBoard">
          <Plus :size="15" aria-hidden="true" />
        </button>
        <button class="board-icon-btn" type="button" title="重命名当前白板" @click="renameCurrent">
          <Pencil :size="15" aria-hidden="true" />
        </button>
        <button class="board-icon-btn danger" type="button" title="删除当前白板" @click="deleteCurrent">
          <Trash2 :size="15" aria-hidden="true" />
        </button>
      </div>

      <div class="board-right">
        <span class="board-save">{{ saveLabel }}</span>
        <button
          class="board-note-btn"
          type="button"
          title="插入便签"
          aria-label="插入便签"
          @click="insertNote"
        >
          <StickyNote :size="15" aria-hidden="true" />
          <span class="hide-sm">便签</span>
        </button>
        <button
          class="board-note-btn"
          type="button"
          :class="{ active: poolOpen }"
          :title="poolOpen ? '收起卡池' : '打开卡池'"
          :aria-label="poolOpen ? '收起卡池' : '打开卡池'"
          @click="poolOpen = !poolOpen"
        >
          <PanelRight :size="15" aria-hidden="true" />
          <span class="hide-sm">卡池</span>
        </button>
      </div>
    </header>

    <div class="board-body">
      <div class="board-stage">
        <BoardCanvasHost
          v-if="booted"
          :key="activeId"
          ref="canvasRef"
          :board-id="activeId"
          :doc="doc"
          :proxy-ready="proxyReady"
          @save="onCanvasSave"
          @ready="onCanvasReady"
        />
        <div v-if="!canvasReady" class="board-loading">
          <span class="board-spinner" aria-hidden="true"></span>
          画布准备中…
        </div>
      </div>
      <div v-show="poolOpen" class="board-pool-wrap">
        <BoardCardPool
          :pool="pool"
          :status="poolStatus"
          @insert="insertCard"
          @close="poolOpen = false"
        />
      </div>
    </div>

    <p v-if="notice" class="board-toast" role="status">{{ notice }}</p>
  </section>

  <section v-else class="board-file">
    <div class="board-file-card">
      <h1>白板需要 http(s) 环境</h1>
      <p>
        画布依赖 Excalidraw 的动态模块与字体，<code>file://</code> 直接双击打开时
        浏览器会拦截。请用本地开发服务器或部署地址访问。
      </p>
      <button class="btn-brand" type="button" @click="navigate({ view: 'home' })">
        返回工具台
      </button>
    </div>
  </section>
</template>

<style scoped>
.board-view {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  min-height: 0;
  background: var(--color-page-bg);
  overflow: hidden;
}
.board-bar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-panel-border);
  background: var(--color-panel-bg);
  backdrop-filter: blur(8px);
  flex-wrap: wrap;
}
.board-left,
.board-right {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.board-back,
.board-icon-btn,
.board-note-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--color-panel-border);
  border-radius: 7px;
  background: var(--color-card-bg);
  color: var(--color-text-muted);
  font-size: 0.8125rem;
  white-space: nowrap;
}
.board-back:hover,
.board-icon-btn:hover,
.board-note-btn:hover {
  border-color: var(--color-brand-faint);
  color: var(--color-brand);
}
.board-icon-btn {
  width: 30px;
  padding: 0;
  justify-content: center;
}
.board-icon-btn.danger:hover {
  color: var(--color-brand);
  border-color: var(--color-brand);
}
.board-note-btn.active {
  color: var(--color-brand);
  border-color: var(--color-brand-faint);
  background: var(--color-brand-soft);
}
.board-divider {
  width: 1px;
  height: 18px;
  background: var(--color-split-line);
}
.board-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 400;
  letter-spacing: 0.08em;
  color: var(--color-text-primary);
  white-space: nowrap;
}
.board-title small {
  font-size: 0.625rem;
  letter-spacing: 0.18em;
  color: var(--color-text-subtle);
}
.board-select {
  max-width: 150px;
  height: 30px;
  padding: 0 6px;
  border: 1px solid var(--color-panel-border);
  border-radius: 7px;
  background: var(--color-card-bg);
  color: var(--color-text-primary);
  font-size: 0.8125rem;
}
.board-save {
  font-size: 0.75rem;
  color: var(--color-text-subtle);
  white-space: nowrap;
}
.board-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}
.board-stage {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.board-pool-wrap {
  flex: none;
  width: 288px;
  min-height: 0;
  height: 100%;
}
.board-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: var(--color-page-bg);
  color: var(--color-text-subtle);
  font-size: 0.875rem;
  z-index: 5;
}
.board-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--color-brand-faint);
  border-top-color: var(--color-brand);
  border-radius: 50%;
  animation: board-spin 0.8s linear infinite;
}
@keyframes board-spin {
  to {
    transform: rotate(360deg);
  }
}
.board-toast {
  position: fixed;
  left: 50%;
  bottom: 22px;
  transform: translateX(-50%);
  z-index: 60;
  margin: 0;
  padding: 7px 14px;
  border: 1px solid var(--color-panel-border);
  border-radius: 999px;
  background: var(--color-tooltip-bg);
  color: var(--color-text-muted);
  font-size: 0.8125rem;
  box-shadow: 0 6px 18px var(--color-shadow);
  pointer-events: none;
}
.board-file {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 70vh;
  padding: 24px;
}
.board-file-card {
  max-width: 520px;
  border: 1px solid var(--color-panel-border);
  border-radius: 12px;
  background: var(--color-panel-bg);
  padding: 28px;
  text-align: center;
}
.board-file-card h1 {
  margin: 0 0 12px;
  font-size: 1.25rem;
}
.board-file-card p {
  margin: 0 0 18px;
  color: var(--color-text-muted);
  line-height: 1.8;
  font-size: 0.875rem;
}
.board-file-card code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--color-brand-soft);
  color: var(--color-brand);
}
.hide-sm {
  display: inline;
}
@media (max-width: 860px) {
  .board-pool-wrap {
    position: absolute;
    inset: 0 0 0 auto;
    width: min(86vw, 300px);
    z-index: 30;
    box-shadow: -10px 0 24px rgba(60, 50, 30, 0.14);
  }
  .board-select {
    max-width: 110px;
  }
  .board-save {
    display: none;
  }
}
@media (max-width: 560px) {
  .hide-sm {
    display: none;
  }
  .board-title small {
    display: none;
  }
  .board-bar {
    padding: 6px 8px;
  }
  .board-right {
    margin-left: auto;
  }
}
</style>
