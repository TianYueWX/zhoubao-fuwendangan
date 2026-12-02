<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { ImagePlus, Images, RefreshCw, Search, X } from "@lucide/vue";
import type { ChatBubblePreset } from "@/tools/bubble/model";

const props = defineProps<{
  open: boolean;
  presets: ChatBubblePreset[];
  loading: boolean;
  error: string;
  uploadError: string;
  selectedId: string;
}>();

const emit = defineEmits<{
  close: [];
  select: [preset: ChatBubblePreset];
  upload: [file: File];
  retry: [];
}>();

const query = ref("");
const searchRef = ref<HTMLInputElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const dragActive = ref(false);
let previousBodyOverflow = "";
let bodyLocked = false;

const filteredPresets = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  if (!keyword) return props.presets;
  return props.presets.filter((preset) =>
    preset.name.toLowerCase().includes(keyword),
  );
});

const hasQuery = computed(() => query.value.trim().length > 0);

function close(): void {
  emit("close");
}

function choosePreset(preset: ChatBubblePreset): void {
  emit("select", preset);
}

function openFilePicker(): void {
  fileInputRef.value?.click();
}

function emitUpload(file: File | undefined): void {
  if (!file) return;
  emit("upload", file);
}

function onFileInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  emitUpload(file);
}

function onDrop(event: DragEvent): void {
  dragActive.value = false;
  emitUpload(event.dataTransfer?.files?.[0]);
}

function clearSearch(): void {
  query.value = "";
  searchRef.value?.focus();
}

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      dragActive.value = false;
      return;
    }
    query.value = "";
    await nextTick();
    searchRef.value?.focus();
  },
);

watch(
  () => props.open,
  (open) => {
    if (typeof document === "undefined") return;
    if (open) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      bodyLocked = true;
    } else if (bodyLocked) {
      document.body.style.overflow = previousBodyOverflow;
      bodyLocked = false;
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (bodyLocked && typeof document !== "undefined") {
    document.body.style.overflow = previousBodyOverflow;
    bodyLocked = false;
  }
});
</script>

<template>
  <Teleport to="body">
    <Transition name="avatar-picker">
      <div
        v-if="open"
        class="avatar-picker-backdrop"
        @click.self="close"
        @keydown.esc="close"
      >
        <section
          class="avatar-picker"
          role="dialog"
          aria-modal="true"
          aria-labelledby="avatar-picker-title"
        >
          <header class="picker-head">
            <div class="picker-title">
              <p class="picker-kicker">
                <Images :size="12" aria-hidden="true" />
                AVATAR LIBRARY
              </p>
              <h2 id="avatar-picker-title">选择头像</h2>
              <p class="picker-sub">
                预设会越来越多，直接搜名字；也可以上传一张临时头像。
              </p>
            </div>
            <button
              type="button"
              class="icon-btn"
              aria-label="关闭头像库"
              @click="close"
            >
              <X :size="16" aria-hidden="true" />
            </button>
          </header>

          <div class="picker-tools">
            <label class="picker-search">
              <Search :size="15" aria-hidden="true" />
              <input
                ref="searchRef"
                v-model="query"
                type="search"
                autocomplete="off"
                placeholder="搜索头像名字…"
                aria-label="搜索头像名字"
              />
              <button
                v-if="hasQuery"
                type="button"
                class="clear-search"
                aria-label="清空搜索"
                @click="clearSearch"
              >
                <X :size="13" aria-hidden="true" />
              </button>
            </label>

            <div class="picker-meta">
              <span class="picker-count">
                {{ hasQuery ? `${filteredPresets.length} / ` : "" }}{{
                  presets.length
                }} 款
              </span>
              <button
                type="button"
                class="refresh-btn"
                :disabled="loading"
                title="重新读取预设列表"
                aria-label="刷新预设列表"
                @click="emit('retry')"
              >
                <RefreshCw
                  :size="13"
                  :class="{ spin: loading }"
                  aria-hidden="true"
                />
                刷新
              </button>
            </div>
          </div>

          <button
            type="button"
            class="picker-upload"
            :class="{ 'is-dragging': dragActive }"
            @click="openFilePicker"
            @dragover.prevent="dragActive = true"
            @dragleave="dragActive = false"
            @drop.prevent="onDrop"
          >
            <span class="upload-icon">
              <ImagePlus :size="19" aria-hidden="true" />
            </span>
            <span class="upload-copy">
              <b>上传临时头像</b>
              <small>PNG / JPG / WebP · 不超过 5MB · 可拖入</small>
            </span>
            <span class="upload-hint">只在本次页面有效</span>
          </button>
          <input
            ref="fileInputRef"
            class="sr-only"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            @change="onFileInput"
          />
          <p v-if="uploadError" class="picker-error picker-upload-error">
            {{ uploadError }}
          </p>

          <div class="picker-body">
            <p v-if="error" class="picker-error">
              预设加载失败：{{ error }}
              <button type="button" class="inline-retry" @click="emit('retry')">
                重试
              </button>
            </p>

            <div v-if="loading" class="picker-grid" aria-hidden="true">
              <div v-for="n in 12" :key="n" class="picker-skeleton">
                <span></span>
              </div>
            </div>

            <div v-else-if="filteredPresets.length" class="picker-grid">
              <button
                v-for="preset in filteredPresets"
                :key="preset.id"
                type="button"
                class="picker-card"
                :class="{ 'is-current': preset.id === selectedId }"
                :title="`使用 ${preset.name} 的头像`"
                @click="choosePreset(preset)"
              >
                <span class="picker-avatar">
                  <img
                    :src="preset.avatar_url"
                    :alt="preset.name"
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                  />
                  <span
                    v-if="preset.id === selectedId"
                    class="current-mark"
                    aria-label="当前头像"
                  >
                    ✓
                  </span>
                </span>
                <span class="picker-name">{{ preset.name }}</span>
              </button>
            </div>

            <div v-else class="picker-empty">
              <Images :size="26" aria-hidden="true" />
              <p v-if="hasQuery">
                没有找到「{{ query.trim() }}」对应的头像。
              </p>
              <p v-else>预设表里还没有可用头像，上传一张也可以。</p>
              <button
                v-if="hasQuery"
                type="button"
                class="empty-reset"
                @click="clearSearch"
              >
                清空搜索
              </button>
            </div>
          </div>

          <footer class="picker-foot">
            <span>头像来自 Supabase 公开 Storage</span>
            <span class="foot-note">选中过的预设图会在本地缓存 7 天</span>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.avatar-picker-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(14, 15, 17, 0.64);
  backdrop-filter: blur(6px);
}

.avatar-picker {
  display: flex;
  width: min(900px, 100%);
  max-height: min(86dvh, 860px);
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(44, 44, 44, 0.16);
  border-radius: 22px;
  background: #f7f4ed;
  color: #2c2c2c;
  box-shadow: 0 34px 90px rgba(0, 0, 0, 0.34);
}

.picker-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  padding: 20px 22px 12px;
}

.picker-kicker {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 3px;
  color: #8a8174;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.22em;
}

.picker-title h2 {
  margin: 0;
  font-family: "Noto Serif SC", "Songti SC", serif;
  font-size: 27px;
  font-weight: 700;
  line-height: 1.2;
}

.picker-sub {
  margin: 5px 0 0;
  color: #6f675c;
  font-size: 11px;
  line-height: 1.6;
}

.icon-btn {
  display: inline-grid;
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 1px solid rgba(44, 44, 44, 0.14);
  border-radius: 999px;
  background: #fffdf7;
  color: #3b4a5a;
  cursor: pointer;
  transition: background 160ms ease, color 160ms ease;
}

.icon-btn:hover {
  background: #2c2c2c;
  color: #f7f4ed;
}

.picker-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 22px 10px;
}

.picker-search {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 10px;
  border: 1px solid rgba(44, 44, 44, 0.18);
  border-radius: 8px;
  background: #fffdf8;
  color: #8a8174;
  transition: border-color 160ms ease, box-shadow 160ms ease;
}

.picker-search:focus-within {
  border-color: #b23a27;
  box-shadow: 0 0 0 2px rgba(178, 58, 39, 0.1);
}

.picker-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #2c2c2c;
  font: inherit;
  font-size: 12px;
}

.picker-search input::placeholder {
  color: #a39a8c;
}

.clear-search {
  display: inline-grid;
  width: 20px;
  height: 20px;
  flex: 0 0 auto;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: rgba(44, 44, 44, 0.08);
  color: #6f675c;
  cursor: pointer;
}

.picker-meta {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.picker-count {
  color: #8a8174;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid rgba(44, 44, 44, 0.16);
  border-radius: 7px;
  background: #fffdf8;
  color: #6f675c;
  font-size: 10px;
  cursor: pointer;
}

.refresh-btn:hover:not(:disabled) {
  border-color: #b23a27;
  color: #b23a27;
}

.refresh-btn:disabled {
  cursor: wait;
  opacity: 0.6;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.picker-upload {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 22px 12px;
  padding: 9px 12px;
  border: 1px dashed rgba(59, 74, 90, 0.38);
  border-radius: 10px;
  background: rgba(255, 253, 248, 0.5);
  color: #3b4a5a;
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease, color 160ms ease;
}

.picker-upload:hover,
.picker-upload.is-dragging {
  border-color: #b23a27;
  background: rgba(178, 58, 39, 0.045);
  color: #b23a27;
}

.upload-icon {
  display: grid;
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 8px;
  background: rgba(178, 58, 39, 0.09);
  color: #b23a27;
}

.upload-copy {
  display: block;
  min-width: 0;
}

.upload-copy b {
  display: block;
  font-size: 11px;
  font-weight: 700;
}

.upload-copy small {
  display: block;
  margin-top: 1px;
  color: #8a8174;
  font-size: 9px;
  line-height: 1.4;
}

.upload-hint {
  margin-left: auto;
  color: #a39a8c;
  font-size: 9px;
  white-space: nowrap;
}

.picker-body {
  min-height: 140px;
  flex: 1;
  overflow-y: auto;
  padding: 0 22px 14px;
  overscroll-behavior: contain;
}

.picker-upload-error {
  margin: 0 22px 10px;
}

.picker-error {
  margin: 0 0 10px;
  padding: 9px 10px;
  border: 1px solid rgba(178, 58, 39, 0.22);
  border-radius: 8px;
  background: rgba(178, 58, 39, 0.05);
  color: #a33a26;
  font-size: 10px;
  line-height: 1.5;
}

.inline-retry {
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: #b23a27;
  font-size: 10px;
  text-decoration: underline;
  cursor: pointer;
}

.picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
  gap: 10px;
}

.picker-card {
  display: block;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid rgba(44, 44, 44, 0.14);
  border-radius: 11px;
  background: #1d1f23;
  cursor: pointer;
  transition: border-color 160ms ease, box-shadow 160ms ease,
    transform 160ms ease;
}

.picker-card:hover {
  transform: translateY(-1px);
  border-color: rgba(178, 58, 39, 0.5);
}

.picker-card.is-current {
  border-color: #b23a27;
  box-shadow: 0 0 0 2px rgba(178, 58, 39, 0.16);
}

.picker-avatar {
  position: relative;
  display: block;
  overflow: hidden;
}

.picker-avatar img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
}

.current-mark {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  width: 19px;
  height: 19px;
  place-items: center;
  border-radius: 999px;
  background: #b23a27;
  color: #fff9f2;
  font-size: 11px;
  font-weight: 700;
}

.picker-name {
  display: block;
  overflow: hidden;
  padding: 6px 5px;
  background: #f7f4ed;
  color: #4a463e;
  font-size: 10px;
  line-height: 1.2;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.picker-skeleton {
  overflow: hidden;
  border-radius: 11px;
  background: #ece6da;
}

.picker-skeleton span {
  display: block;
  aspect-ratio: 1;
  background: linear-gradient(
    100deg,
    rgba(44, 44, 44, 0.05) 20%,
    rgba(44, 44, 44, 0.11) 40%,
    rgba(44, 44, 44, 0.05) 60%
  );
  background-size: 200% 100%;
  animation: shimmer 1.4s linear infinite;
}

@keyframes shimmer {
  to {
    background-position: -200% 0;
  }
}

.picker-skeleton::after {
  content: "";
  display: block;
  height: 24px;
  background: #f7f4ed;
}

.picker-empty {
  display: grid;
  place-items: center;
  gap: 8px;
  min-height: 180px;
  padding: 20px;
  color: #8a8174;
  font-size: 11px;
  line-height: 1.6;
  text-align: center;
}

.picker-empty p {
  margin: 0;
}

.empty-reset {
  padding: 4px 9px;
  border: 1px solid rgba(44, 44, 44, 0.16);
  border-radius: 999px;
  background: #fffdf8;
  color: #6f675c;
  font-size: 10px;
  cursor: pointer;
}

.picker-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 22px 13px;
  border-top: 1px solid rgba(44, 44, 44, 0.09);
  color: #8a8174;
  font-size: 9px;
}

.foot-note {
  color: #a39a8c;
}

.avatar-picker-enter-active,
.avatar-picker-leave-active {
  transition: opacity 180ms ease;
}

.avatar-picker-enter-active .avatar-picker,
.avatar-picker-leave-active .avatar-picker {
  transition: transform 180ms ease, opacity 180ms ease;
}

.avatar-picker-enter-from,
.avatar-picker-leave-to {
  opacity: 0;
}

.avatar-picker-enter-from .avatar-picker,
.avatar-picker-leave-to .avatar-picker {
  opacity: 0;
  transform: translateY(8px) scale(0.99);
}

@media (max-width: 620px) {
  .avatar-picker-backdrop {
    padding: 0;
  }

  .avatar-picker {
    width: 100%;
    max-height: 100dvh;
    height: 100dvh;
    border: 0;
    border-radius: 0;
  }

  .picker-head {
    padding: 16px 16px 10px;
  }

  .picker-title h2 {
    font-size: 23px;
  }

  .picker-sub {
    max-width: 260px;
  }

  .picker-tools {
    flex-wrap: wrap;
    padding: 0 16px 8px;
  }

  .picker-search {
    flex: 1 1 100%;
  }

  .picker-meta {
    width: 100%;
    justify-content: space-between;
  }

  .picker-upload {
    margin: 0 16px 10px;
  }

  .upload-hint {
    display: none;
  }

  .picker-body {
    padding: 0 16px 12px;
  }

  .picker-grid {
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 8px;
  }

  .picker-name {
    font-size: 9px;
  }

  .picker-foot {
    padding: 8px 16px 11px;
  }

  .foot-note {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .avatar-picker,
  .avatar-picker-backdrop,
  .avatar-picker-enter-active .avatar-picker,
  .avatar-picker-leave-active .avatar-picker {
    transition: none;
  }
}
</style>
