<script setup lang="ts">
/**
 * BoardCanvasHost.vue · Excalidraw React 岛的 Vue 边界。
 *
 * 只做三件事：挂载 / 卸载 / 把 Vue 侧的方法转给 canvas.ts。
 * 盘位切换靠父组件的 :key —— React 岛整体重建，Excalidraw 的
 * undo 历史也跟着清空，不会把上一块白板的历史混进来。
 */
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import type { BoardCanvas } from '@/tools/board/canvas';
import type { BoardCardItem } from '@/tools/board/pool';

const props = defineProps<{
  boardId: string;
  doc: string | null;
  proxyReady: boolean;
}>();

const emit = defineEmits<{
  save: [json: string, boardId: string];
  ready: [];
}>();

const host = ref<HTMLElement | null>(null);
const canvas = shallowRef<BoardCanvas | null>(null);
let alive = true;

onMounted(async () => {
  if (!host.value) return;
  // Excalidraw 约 1.5MB，只有真正打开白板时才拉这个 chunk。
  const { BoardCanvas } = await import('@/tools/board/canvas');
  if (!alive || !host.value) return;
  canvas.value = new BoardCanvas(host.value, {
    doc: props.doc,
    proxyReady: props.proxyReady,
    onSave: (json) => emit('save', json, props.boardId),
    onReady: () => emit('ready'),
  });
});
onBeforeUnmount(() => {
  alive = false;
  canvas.value?.destroy();
  canvas.value = null;
});

async function insertCard(item: BoardCardItem, offset = 0): Promise<void> {
  await canvas.value?.insertCard(item, offset);
}
function insertNote(): void {
  canvas.value?.insertNote();
}
function serialize(): string {
  return canvas.value?.serialize() ?? '';
}
function focus(): void {
  canvas.value?.focus();
}

defineExpose({ insertCard, insertNote, serialize, focus });
</script>

<template>
  <div ref="host" class="board-canvas-host"></div>
</template>

<style scoped>
.board-canvas-host {
  position: absolute;
  inset: 0;
}
.board-canvas-host :deep(.excalidraw) {
  width: 100%;
  height: 100%;
}
</style>
