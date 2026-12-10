<script setup lang="ts">
/**
 * ScoreDialog.vue · 记分工具的确认弹层
 *
 * 不用原生 <dialog>：记分页可能整页旋转布局，原生 dialog 的定位与
 * 背景滚动锁在移动端表现不一致；这里用 Teleport + 固定遮罩，行为可控。
 */
import { onBeforeUnmount, watch } from 'vue';
import { X } from '@lucide/vue';

const props = defineProps<{
  open: boolean;
  title: string;
  note?: string;
  /** false = 必须做出选择（刷新后的「继续/重开」询问） */
  dismissable?: boolean;
}>();

const emit = defineEmits<{ (e: 'close'): void }>();

function close(): void {
  if (props.dismissable === false) return;
  emit('close');
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) close();
}

watch(
  () => props.open,
  (open) => {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) window.addEventListener('keydown', onKeydown);
    else window.removeEventListener('keydown', onKeydown);
  }
);

onBeforeUnmount(() => {
  if (typeof document === 'undefined') return;
  document.body.style.overflow = '';
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="score-dialog-mask" @click.self="close">
      <div class="score-dialog" role="dialog" aria-modal="true" :aria-label="title">
        <header class="sd-head">
          <div class="min-w-0">
            <span class="sd-eyebrow">Score Sheet</span>
            <h2>{{ title }}</h2>
          </div>
          <button
            v-if="dismissable !== false"
            type="button"
            class="sd-close"
            aria-label="关闭"
            @click="close"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </header>
        <p v-if="note" class="sd-note">{{ note }}</p>
        <div class="sd-body"><slot /></div>
        <footer v-if="$slots.footer" class="sd-foot"><slot name="footer" /></footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.score-dialog-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(28, 24, 18, 0.42);
  backdrop-filter: blur(3px);
}
.score-dialog {
  width: min(460px, 100%);
  max-height: min(86dvh, 720px);
  overflow-y: auto;
  padding: 20px;
  border: 1px solid var(--color-card-border);
  border-radius: 14px;
  background: var(--color-card-bg);
  box-shadow: 0 28px 70px -30px rgba(40, 30, 12, 0.6);
}
.sd-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.sd-eyebrow {
  display: block;
  margin-bottom: 4px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--color-brand);
}
.sd-head h2 {
  font-family: "Noto Serif SC", "Songti SC", STSong, SimSun, serif;
  font-size: 21px;
  font-weight: 800;
  line-height: 1.35;
  color: var(--color-text-primary);
}
.sd-close {
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border: 1px solid var(--color-card-border);
  border-radius: 999px;
  color: var(--color-text-subtle);
  background: transparent;
}
.sd-close:hover {
  color: var(--color-brand);
  border-color: var(--color-brand-faint);
}
.sd-note {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--color-text-subtle);
}
.sd-body {
  margin-top: 16px;
}
.sd-foot {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 22px;
  padding-top: 14px;
  border-top: 1px solid var(--color-panel-border);
}
.sd-foot :deep(button) {
  min-height: 38px;
  padding: 0 18px;
  font-size: 13px;
  font-weight: 600;
}
</style>
