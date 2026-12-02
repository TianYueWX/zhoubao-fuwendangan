<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  Check,
  Copy,
  Download,
  Images,
  LoaderCircle,
  MessageCircle,
  RotateCcw,
  X,
} from "@lucide/vue";
import AvatarCropDialog from "@/components/bubble/AvatarCropDialog.vue";
import AvatarPickerDialog from "@/components/bubble/AvatarPickerDialog.vue";
import { restSelect } from "@/tools/sources/rest";
import {
  BUBBLE_DESIGN,
  BUBBLE_EXPORT_SIZES,
  BUBBLE_FONTS,
  BUBBLE_PALETTES,
  bubbleFont,
  colorAlpha,
  colorHex,
  createDefaultSpec,
  formatBytes,
  hexToRgba,
  layoutSticker,
  type BubbleColorKey,
  type BubbleExportSizeId,
  type BubbleFontId,
  type BubbleLayout,
  type BubblePalette,
  type BubbleSpec,
  type ChatBubblePreset,
  withColorAlpha,
} from "@/tools/bubble/model";
import {
  paintSticker,
  renderStickerBlob,
  type RenderedSticker,
} from "@/tools/bubble/render";
import { loadAvatarImage } from "@/tools/bubble/avatarCache";
import { prepareBubbleFont } from "@/tools/bubble/fonts";

const spec = reactive<BubbleSpec>(createDefaultSpec());
const presets = ref<ChatBubblePreset[]>([]);
const presetsLoading = ref(true);
const presetsError = ref("");
const presetId = ref("");
const avatarUrl = ref("");
const avatarName = ref("尚未选择头像");
const avatarImage = shallowRef<HTMLImageElement | null>(null);
const avatarLoading = ref(false);
const avatarError = ref("");
const uploadError = ref("");
const pickerOpen = ref(false);
const cropOpen = ref(false);
const cropSource = ref("");
const canvasRef = ref<HTMLCanvasElement | null>(null);
const layout = shallowRef<BubbleLayout | null>(null);
const activePalette = ref("dark");
const exportSizeId = ref<BubbleExportSizeId>("large");
const exportEstimate = ref<{
  width: number;
  height: number;
  bytes: number;
} | null>(null);
const estimateBusy = ref(false);
const exporting = ref(false);
const copying = ref(false);
const toast = ref("");
const toastTone = ref<"ok" | "error">("ok");
const fontLoading = ref(true);
const fontReadyTick = ref(0);

const colorFields: ReadonlyArray<{ key: BubbleColorKey; label: string }> = [
  { key: "backgroundColor", label: "背景色" },
  { key: "bubbleColor", label: "气泡色" },
  { key: "textColor", label: "文字色" },
  { key: "avatarBackground", label: "头像底色" },
];

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const currentFont = computed(() => bubbleFont(spec.fontId));
const fontWeightOptions = computed(() => currentFont.value.weights);
const exportSize = computed(
  () =>
    BUBBLE_EXPORT_SIZES.find((size) => size.id === exportSizeId.value)
    ?? BUBBLE_EXPORT_SIZES[2]!,
);
const previewDimensions = computed(() =>
  layout.value ? `${layout.value.width} × ${layout.value.height}` : "—",
);
const hasAvatar = computed(() => Boolean(avatarUrl.value));
const isBackgroundTransparent = computed(
  () => colorAlpha(spec.backgroundColor) === 0,
);
const exportBusy = computed(() => exporting.value || copying.value);
const estimateLabel = computed(() => {
  const estimate = exportEstimate.value;
  if (!estimate) return estimateBusy.value ? "正在估算…" : "等待生成";
  return `${estimate.width} × ${estimate.height} · ${formatBytes(estimate.bytes)}`;
});

let renderFrame = 0;
let estimateTimer = 0;
let toastTimer = 0;
let fontSeq = 0;
let avatarSeq = 0;
let presetSeq = 0;
let estimateSeq = 0;

function showToast(message: string, tone: "ok" | "error" = "ok"): void {
  toast.value = message;
  toastTone.value = tone;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.value = "";
  }, 2_800);
}

function scheduleRender(): void {
  if (typeof window === "undefined") return;
  if (renderFrame) cancelAnimationFrame(renderFrame);
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    renderPreview();
  });
}

function renderPreview(): void {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const nextLayout = layoutSticker(ctx, spec);
  layout.value = nextLayout;
  const scale = Math.min(
    1,
    BUBBLE_DESIGN.previewMaxWidth / Math.max(nextLayout.width, 1),
  );
  paintSticker(canvas, spec, avatarImage.value, nextLayout, scale);
}

function scheduleEstimate(): void {
  if (typeof window === "undefined") return;
  if (estimateTimer) window.clearTimeout(estimateTimer);
  estimateTimer = window.setTimeout(() => {
    estimateTimer = 0;
    void refreshEstimate();
  }, 450);
}

async function buildExportBlob(): Promise<RenderedSticker> {
  await prepareBubbleFont(currentFont.value, spec.fontWeight, spec.text);
  return renderStickerBlob(spec, avatarImage.value, exportSize.value.longEdge);
}

function rememberEstimate(result: RenderedSticker): void {
  exportEstimate.value = {
    width: result.width,
    height: result.height,
    bytes: result.blob.size,
  };
}

async function refreshEstimate(): Promise<void> {
  const seq = ++estimateSeq;
  estimateBusy.value = true;
  try {
    const result = await buildExportBlob();
    if (seq !== estimateSeq) return;
    rememberEstimate(result);
  } catch {
    if (seq === estimateSeq) exportEstimate.value = null;
  } finally {
    if (seq === estimateSeq) estimateBusy.value = false;
  }
}

function fileNameFor(result: RenderedSticker): string {
  return `聊天泡泡_${result.width}x${result.height}.png`;
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_200);
}

async function exportPng(): Promise<void> {
  if (exportBusy.value) return;
  exporting.value = true;
  try {
    const result = await buildExportBlob();
    rememberEstimate(result);
    downloadBlob(result.blob, fileNameFor(result));
    showToast(`已导出 ${result.width} × ${result.height} PNG`);
  } catch (cause) {
    showToast(
      cause instanceof Error ? cause.message : "导出失败，请重试",
      "error",
    );
  } finally {
    exporting.value = false;
  }
}

async function copyPng(): Promise<void> {
  if (exportBusy.value) return;
  copying.value = true;
  let result: RenderedSticker | null = null;

  try {
    result = await buildExportBlob();
    const ClipboardItemCtor = (
      window as unknown as { ClipboardItem?: typeof ClipboardItem }
    ).ClipboardItem;

    if (
      !ClipboardItemCtor
      || !navigator.clipboard
      || typeof navigator.clipboard.write !== "function"
    ) {
      throw new Error("当前浏览器不支持复制图片");
    }

    await navigator.clipboard.write([
      new ClipboardItemCtor({ "image/png": result.blob }),
    ]);
    rememberEstimate(result);
    showToast(`已复制 ${result.width} × ${result.height} PNG 到剪贴板`);
  } catch (cause) {
    if (result) {
      downloadBlob(result.blob, fileNameFor(result));
      rememberEstimate(result);
      showToast("复制失败，已改为下载 PNG", "error");
    } else {
      showToast(
        cause instanceof Error ? cause.message : "复制失败，请重试",
        "error",
      );
    }
  } finally {
    copying.value = false;
  }
}

async function syncFont(): Promise<void> {
  const seq = ++fontSeq;
  fontLoading.value = true;
  try {
    await prepareBubbleFont(currentFont.value, spec.fontWeight, spec.text);
  } catch {
    // 字体加载失败时保留系统回退，Canvas 仍然可用。
  }
  if (seq !== fontSeq) return;
  fontLoading.value = false;
  fontReadyTick.value += 1;
}

async function loadPresets(): Promise<void> {
  const seq = ++presetSeq;
  presetsLoading.value = true;
  presetsError.value = "";

  try {
    const { rows } = await restSelect<ChatBubblePreset>(
      "chat_bubble_presets",
      {
        columns: "id,name,avatar_url,sort_order,is_active",
        filters: [{ column: "is_active", op: "eq", value: true }],
        order: "sort_order.asc,created_at.asc",
      },
    );

    if (seq !== presetSeq) return;
    presets.value = rows.filter(
      (row) => row.is_active !== false && Boolean(row.avatar_url),
    );

    const first = presets.value[0];
    if (!avatarUrl.value && first) {
      void selectPreset(first);
    }
  } catch (cause) {
    if (seq !== presetSeq) return;
    presetsError.value = cause instanceof Error
      ? cause.message
      : "预设加载失败";
  } finally {
    if (seq === presetSeq) presetsLoading.value = false;
  }
}

async function setAvatar(
  url: string,
  name: string,
  preset = "",
): Promise<void> {
  const seq = ++avatarSeq;
  presetId.value = preset;
  avatarName.value = name;
  avatarUrl.value = url;
  avatarImage.value = null;
  avatarError.value = "";
  uploadError.value = "";

  if (!url) {
    avatarLoading.value = false;
    return;
  }

  avatarLoading.value = true;
  try {
    const image = await loadAvatarImage(url);
    if (seq !== avatarSeq) return;
    avatarImage.value = image;
    scheduleRender();
    scheduleEstimate();
  } catch (cause) {
    if (seq !== avatarSeq) return;
    avatarError.value = cause instanceof Error
      ? cause.message
      : "头像加载失败";
  } finally {
    if (seq === avatarSeq) avatarLoading.value = false;
  }
}

function selectPreset(preset: ChatBubblePreset): void {
  if (!preset.avatar_url) return;
  void setAvatar(preset.avatar_url, preset.name, preset.id);
}

function clearAvatar(): void {
  void setAvatar("", "尚未选择头像");
}

function retryAvatar(): void {
  if (!avatarUrl.value) return;
  void setAvatar(avatarUrl.value, avatarName.value, presetId.value);
}

function openAvatarPicker(): void {
  uploadError.value = "";
  pickerOpen.value = true;
}

function closeAvatarPicker(): void {
  pickerOpen.value = false;
}

function handlePickerSelect(preset: ChatBubblePreset): void {
  selectPreset(preset);
  closeAvatarPicker();
}

function validateUpload(file: File): boolean {
  uploadError.value = "";
  const supportedType = IMAGE_TYPES.has(file.type);
  const supportedName = /\.(png|jpe?g|webp)$/i.test(file.name);
  if (!supportedType && !supportedName) {
    uploadError.value = "只支持 PNG / JPG / WebP 图片";
    return false;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    uploadError.value = "图片不能超过 5MB";
    return false;
  }
  return true;
}

function openCropForFile(file: File): void {
  if (cropSource.value) URL.revokeObjectURL(cropSource.value);
  cropSource.value = URL.createObjectURL(file);
  cropOpen.value = true;
}

async function handlePickerUpload(file: File): Promise<void> {
  if (!validateUpload(file)) {
    return;
  }
  /* 先关头像库，等 body 滚动锁恢复，再打开裁切弹窗，避免两把锁互相覆盖 */
  pickerOpen.value = false;
  await nextTick();
  openCropForFile(file);
}

function closeCrop(): void {
  cropOpen.value = false;
  if (cropSource.value) {
    URL.revokeObjectURL(cropSource.value);
    cropSource.value = "";
  }
}

function applyCrop(dataUrl: string): void {
  closeCrop();
  void setAvatar(dataUrl, "临时头像");
  showToast("头像已裁切");
}

function applyPalette(palette: BubblePalette): void {
  spec.backgroundColor = palette.backgroundColor;
  spec.bubbleColor = palette.bubbleColor;
  spec.textColor = palette.textColor;
  spec.avatarBackground = palette.avatarBackground;
  activePalette.value = palette.id;
}

function onColorInput(key: BubbleColorKey, event: Event): void {
  const input = event.target as HTMLInputElement;
  spec[key] = withColorAlpha(input.value, colorAlpha(spec[key]));
  activePalette.value = "";
}

function onColorAlphaInput(key: BubbleColorKey, event: Event): void {
  const input = event.target as HTMLInputElement;
  spec[key] = withColorAlpha(spec[key], Number(input.value) / 100);
  activePalette.value = "";
}

function chooseFont(id: BubbleFontId): void {
  spec.fontId = id;
  const font = bubbleFont(id);
  if (!font.weights.includes(spec.fontWeight)) {
    spec.fontWeight = font.weights[0] ?? 400;
  }
}

function setWeight(weight: number): void {
  spec.fontWeight = weight;
}

function resetAll(): void {
  Object.assign(spec, createDefaultSpec());
  activePalette.value = "dark";
  exportSizeId.value = "large";
  uploadError.value = "";

  const first = presets.value[0];
  if (first) selectPreset(first);
  else clearAvatar();

  showToast("已恢复默认设置");
}

watch(
  () => [spec.fontId, spec.fontWeight, spec.text] as const,
  () => {
    void syncFont();
  },
  { immediate: true },
);

watch(spec, scheduleRender, { deep: true });
watch([avatarImage, fontReadyTick], scheduleRender);
watch(spec, scheduleEstimate, { deep: true });
watch([avatarImage, fontReadyTick, exportSizeId], scheduleEstimate);

onMounted(() => {
  void loadPresets();
  void nextTick(() => {
    renderPreview();
    scheduleEstimate();
  });
});

onBeforeUnmount(() => {
  if (renderFrame) cancelAnimationFrame(renderFrame);
  if (estimateTimer) window.clearTimeout(estimateTimer);
  if (toastTimer) window.clearTimeout(toastTimer);
  fontSeq += 1;
  avatarSeq += 1;
  presetSeq += 1;
  estimateSeq += 1;
  if (cropSource.value) URL.revokeObjectURL(cropSource.value);
});
</script>

<template>
  <section class="bubble-view">
    <header class="bubble-head">
      <div class="bubble-head-main">
        <p class="bubble-kicker">
          <MessageCircle :size="13" aria-hidden="true" />
          <span>CHAT STICKER</span>
          <i aria-hidden="true"></i>
          <span>RIFTBOUND TOOL</span>
        </p>
        <h1 class="font-display">聊天泡泡</h1>
        <p class="bubble-lead">
          把头像和一句话，装进一枚聊天气泡。调好配色与字型，导出 PNG 就能直接发。
        </p>
      </div>
      <div class="bubble-head-side">
        <div class="bubble-stamp">表情工坊 · 001</div>
        <button type="button" class="reset-btn" @click="resetAll">
          <RotateCcw :size="14" aria-hidden="true" />
          恢复默认
        </button>
      </div>
    </header>

    <div class="bubble-rule" aria-hidden="true"><span></span></div>

    <div class="bubble-workspace">
      <aside class="bubble-controls" aria-label="聊天泡泡设置">
        <section class="control-section">
          <div class="section-head">
            <span class="section-index">01</span>
            <h2>头像</h2>
            <span class="section-note">预设库 / 上传</span>
          </div>

          <div class="avatar-selected">
            <div
              class="avatar-selected-art"
              :style="{ backgroundColor: spec.avatarBackground }"
            >
              <img
                v-if="avatarUrl"
                :src="avatarUrl"
                :alt="avatarName"
                draggable="false"
              />
              <span v-else class="avatar-selected-empty">
                <Images :size="20" aria-hidden="true" />
              </span>
              <span v-if="avatarLoading" class="avatar-selected-loading">
                <LoaderCircle :size="16" class="spin" aria-hidden="true" />
              </span>
            </div>
            <div class="avatar-selected-copy">
              <span class="mini-label">当前头像</span>
              <b>{{ avatarName }}</b>
              <small v-if="avatarLoading">正在加载头像…</small>
              <small v-else-if="presetsLoading">正在读取头像库…</small>
              <small v-else>
                {{ presets.length }} 款预设可选 · 也可以临时上传
              </small>
            </div>
          </div>

          <div class="avatar-actions">
            <button
              type="button"
              class="btn-secondary avatar-picker-btn"
              @click="openAvatarPicker"
            >
              <Images :size="15" aria-hidden="true" />
              打开头像库
            </button>
            <button
              v-if="hasAvatar"
              type="button"
              class="text-btn"
              @click="clearAvatar"
            >
              移除
            </button>
          </div>

          <p v-if="presetsError" class="error-note">
            头像库读取失败：{{ presetsError }}
            <button type="button" class="text-btn" @click="openAvatarPicker">
              查看
            </button>
          </p>
          <p v-if="uploadError" class="error-note">
            {{ uploadError }}
            <button type="button" class="text-btn" @click="openAvatarPicker">
              重新选择
            </button>
          </p>
          <p v-if="avatarError" class="error-note">
            {{ avatarError }}
            <button type="button" class="text-btn" @click="retryAvatar">
              重试
            </button>
          </p>

        </section>

        <section class="control-section">
          <div class="section-head">
            <span class="section-index">02</span>
            <h2>配色</h2>
            <span class="section-note">四色均可调透明度</span>
          </div>

          <div class="palette-grid">
            <button
              v-for="palette in BUBBLE_PALETTES"
              :key="palette.id"
              type="button"
              class="palette-card"
              :class="{ 'is-active': activePalette === palette.id }"
              @click="applyPalette(palette)"
            >
              <span class="palette-dots" aria-hidden="true">
                <i :style="{ backgroundColor: hexToRgba(palette.backgroundColor) }"></i>
                <i :style="{ backgroundColor: hexToRgba(palette.bubbleColor) }"></i>
                <i :style="{ backgroundColor: hexToRgba(palette.textColor) }"></i>
              </span>
              <span>{{ palette.label }}</span>
            </button>
          </div>

          <p class="color-hint">
            背景、气泡、文字和头像底色都可以调透明度；背景拉到 0% 就是透明贴纸。
          </p>

          <div class="color-list">
            <div
              v-for="field in colorFields"
              :key="field.key"
              class="color-row"
            >
              <div class="color-row-head">
                <span>{{ field.label }}</span>
                <span class="color-control">
                  <input
                    type="color"
                    :value="colorHex(spec[field.key])"
                    :aria-label="`${field.label}基色`"
                    @input="onColorInput(field.key, $event)"
                  />
                  <code>{{ colorHex(spec[field.key]) }}</code>
                  <span class="alpha-value">
                    {{ Math.round(colorAlpha(spec[field.key]) * 100) }}%
                  </span>
                </span>
              </div>
              <input
                class="alpha-range"
                type="range"
                min="0"
                max="100"
                step="1"
                :value="Math.round(colorAlpha(spec[field.key]) * 100)"
                :style="{ '--alpha-progress': `${Math.round(colorAlpha(spec[field.key]) * 100)}%` }"
                :aria-label="`${field.label}透明度`"
                @input="onColorAlphaInput(field.key, $event)"
              />
            </div>
          </div>
        </section>

        <section class="control-section">
          <div class="section-head">
            <span class="section-index">03</span>
            <h2>文字</h2>
            <span class="section-note">自动换行 · 不限行数</span>
          </div>

          <label class="field">
            <span class="field-label">
              <span>内容</span>
              <b>{{ spec.text.length }} / 120</b>
            </span>
            <textarea
              v-model="spec.text"
              maxlength="120"
              rows="3"
              placeholder="写一句想说的话…"
              aria-label="聊天气泡文字"
            ></textarea>
          </label>

          <div class="field">
            <div class="field-label">
              <span>字体</span>
              <span v-if="fontLoading" class="field-value">载入中…</span>
            </div>
            <div class="font-grid">
              <button
                v-for="font in BUBBLE_FONTS"
                :key="font.id"
                type="button"
                class="font-card"
                :class="{ 'is-active': spec.fontId === font.id }"
                @click="chooseFont(font.id)"
              >
                <span
                  class="font-sample"
                  :style="{ fontFamily: font.family }"
                  aria-hidden="true"
                >字</span>
                <span>
                  <span class="font-name">{{ font.label }}</span>
                  <span class="font-latin">{{ font.id }}</span>
                </span>
              </button>
            </div>
          </div>

          <div class="field">
            <div class="field-label-row">
              <span>字重</span>
              <span class="field-value">{{ spec.fontWeight }}</span>
            </div>
            <div class="weight-row">
              <button
                v-for="weight in fontWeightOptions"
                :key="weight"
                type="button"
                class="weight-chip"
                :class="{ 'is-active': spec.fontWeight === weight }"
                @click="setWeight(weight)"
              >
                {{ weight }}
              </button>
            </div>
            <p v-if="fontWeightOptions.length === 1" class="field-hint">
              这款字体只有常规字重，导出时会保持 400。
            </p>
          </div>

          <div class="range-field">
            <div class="field-label-row">
              <label for="bubble-font-size">字号</label>
              <span class="field-value">{{ spec.fontSize }} px</span>
            </div>
            <input
              id="bubble-font-size"
              v-model.number="spec.fontSize"
              type="range"
              min="120"
              max="360"
              step="2"
            />
          </div>
        </section>

        <section class="control-section">
          <div class="section-head">
            <span class="section-index">04</span>
            <h2>版式</h2>
            <span class="section-note">固定宽度 / 跟随文字</span>
          </div>

          <div class="field">
            <div class="field-label-row">
              <span>气泡宽度</span>
              <span class="field-value">
                {{ spec.widthMode === "fixed" ? "固定" : "最大" }}
              </span>
            </div>
            <div class="segmented" role="group" aria-label="气泡宽度模式">
              <button
                type="button"
                :class="{ 'is-active': spec.widthMode === 'fixed' }"
                @click="spec.widthMode = 'fixed'"
              >
                固定宽度
              </button>
              <button
                type="button"
                :class="{ 'is-active': spec.widthMode === 'fit' }"
                @click="spec.widthMode = 'fit'"
              >
                适应文字
              </button>
            </div>
            <div class="range-field range-field-tight">
              <div class="field-label-row">
                <label for="bubble-width">
                  {{ spec.widthMode === "fixed" ? "宽度" : "最大宽度" }}
                </label>
                <span class="field-value">{{ spec.bubbleWidth }} px</span>
              </div>
              <input
                id="bubble-width"
                v-model.number="spec.bubbleWidth"
                type="range"
                min="600"
                max="1800"
                step="20"
              />
            </div>
          </div>

          <div class="range-field">
            <div class="field-label-row">
              <label for="bubble-margin">外留白</label>
              <span class="field-value">
                {{ isBackgroundTransparent ? 0 : spec.margin }} px
              </span>
            </div>
            <input
              id="bubble-margin"
              v-model.number="spec.margin"
              type="range"
              min="0"
              max="80"
              step="2"
              :disabled="isBackgroundTransparent"
            />
            <p class="field-hint">
              {{
                isBackgroundTransparent
                  ? "背景完全透明时自动贴边，导出时没有外围留白。"
                  : "有底色时留一圈边，避免气泡贴到图边。"
              }}
            </p>
          </div>
        </section>
      </aside>

      <section class="bubble-preview-column" aria-label="预览与导出">
        <div class="preview-card">
          <div class="preview-bar">
            <span>预览 <em>PREVIEW</em></span>
            <span>{{ previewDimensions }}</span>
          </div>

          <div class="canvas-stage">
            <canvas
              ref="canvasRef"
              class="sticker-canvas"
              role="img"
              :aria-label="`聊天气泡预览：${spec.text || '空白'}，导出为 ${exportSize.longEdge} 像素长边 PNG`"
            ></canvas>
            <div v-if="avatarLoading" class="canvas-status">
              <LoaderCircle class="spin" :size="13" aria-hidden="true" />
              头像加载中
            </div>
          </div>

          <div class="preview-foot">
            <div class="preview-meta">
              <span>设计尺寸 <b>{{ previewDimensions }}</b></span>
              <span>长边 <b>{{ exportSize.longEdge }} px</b></span>
            </div>

            <div class="export-block">
              <div class="export-head">
                <span class="mini-label">输出尺寸</span>
                <span class="export-hint">按长边导出 PNG</span>
              </div>
              <div class="size-grid">
                <button
                  v-for="size in BUBBLE_EXPORT_SIZES"
                  :key="size.id"
                  type="button"
                  class="size-card"
                  :class="{ 'is-active': exportSizeId === size.id }"
                  :aria-pressed="exportSizeId === size.id"
                  @click="exportSizeId = size.id"
                >
                  <b>{{ size.label }}</b>
                  <small>{{ size.detail }}</small>
                </button>
              </div>
            </div>

            <div class="action-row">
              <button
                type="button"
                class="btn-primary"
                :disabled="exportBusy || avatarLoading"
                @click="exportPng"
              >
                <LoaderCircle
                  v-if="exporting"
                  class="spin"
                  :size="15"
                  aria-hidden="true"
                />
                <Download v-else :size="15" aria-hidden="true" />
                {{ exporting ? "导出中…" : "导出 PNG" }}
              </button>
              <button
                type="button"
                class="btn-secondary"
                :disabled="exportBusy || avatarLoading"
                @click="copyPng"
              >
                <LoaderCircle
                  v-if="copying"
                  class="spin"
                  :size="15"
                  aria-hidden="true"
                />
                <Copy v-else :size="15" aria-hidden="true" />
                {{ copying ? "复制中…" : "复制图片" }}
              </button>
            </div>

            <div class="output-meta">
              <span>预计文件 <b>{{ estimateLabel }}</b></span>
              <span v-if="estimateBusy" class="estimate-state">
                <LoaderCircle class="spin" :size="11" aria-hidden="true" />
                更新中
              </span>
              <span v-else>PNG · 透明可直接粘贴</span>
            </div>
          </div>
        </div>

        <p class="privacy-note">
          上传头像只在当前页面内存中使用，不会上传到服务器。预设头像来自 Supabase 公开 Storage，选中过的图会在本地缓存 7 天。
        </p>
      </section>
    </div>

    <Transition name="toast">
      <div
        v-if="toast"
        class="toast"
        :class="{ 'is-error': toastTone === 'error' }"
        role="status"
        aria-live="polite"
      >
        <Check v-if="toastTone !== 'error'" :size="15" aria-hidden="true" />
        <X v-else :size="15" aria-hidden="true" />
        {{ toast }}
      </div>
    </Transition>

    <AvatarPickerDialog
      :open="pickerOpen"
      :presets="presets"
      :loading="presetsLoading"
      :error="presetsError"
      :upload-error="uploadError"
      :selected-id="presetId"
      @close="closeAvatarPicker"
      @select="handlePickerSelect"
      @upload="handlePickerUpload"
      @retry="loadPresets"
    />

    <AvatarCropDialog
      :open="cropOpen"
      :src="cropSource"
      @close="closeCrop"
      @apply="applyCrop"
    />
  </section>
</template>

<style scoped>
.bubble-view {
  --bubble-paper: #f4f1ea;
  --bubble-card: #fffdf7;
  --bubble-ink: #2c2c2c;
  --bubble-brand: #b23a27;
  --bubble-accent: #c59b46;
  --bubble-muted: #6f675c;
  --bubble-subtle: #9a9184;
  --bubble-line: rgba(44, 44, 44, 0.14);
  --bubble-line-strong: rgba(44, 44, 44, 0.24);
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
  padding-bottom: 36px;
  color: var(--bubble-ink);
}

.bubble-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  padding-bottom: 20px;
}

.bubble-head-main {
  min-width: 0;
}

.bubble-kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  color: var(--bubble-brand);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.2em;
}

.bubble-kicker i {
  display: block;
  width: 24px;
  height: 1px;
  background: currentColor;
  opacity: 0.45;
}

.bubble-head h1 {
  margin: 0;
  font-size: clamp(30px, 4vw, 44px);
  font-weight: 900;
  letter-spacing: 0.06em;
  line-height: 1.12;
}

.bubble-lead {
  max-width: 620px;
  margin: 10px 0 0;
  color: var(--bubble-muted);
  font-size: 12px;
  line-height: 1.8;
}

.bubble-head-side {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
}

.bubble-stamp {
  padding: 7px 10px;
  transform: rotate(-1.2deg);
  border: 1px solid rgba(178, 58, 39, 0.42);
  color: var(--bubble-brand);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.16em;
  white-space: nowrap;
}

.reset-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 2px;
  border: 0;
  background: none;
  color: var(--bubble-muted);
  font-size: 11px;
  cursor: pointer;
}

.reset-btn:hover {
  color: var(--bubble-brand);
}

.bubble-rule {
  position: relative;
  height: 1px;
  margin-bottom: 24px;
  background: var(--bubble-line-strong);
}

.bubble-rule span {
  position: absolute;
  top: -3px;
  left: 0;
  width: 56px;
  height: 7px;
  background: var(--bubble-brand);
}

.bubble-workspace {
  display: grid;
  grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
  gap: 26px;
  align-items: start;
}

/* ── 左侧调试区 ─────────────────────────────────────────────── */

.bubble-controls {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--bubble-line);
  border-radius: 14px;
  background: rgba(255, 253, 247, 0.74);
  box-shadow: 0 16px 44px rgba(44, 44, 44, 0.05);
}

.control-section {
  padding: 18px 20px 20px;
  border-bottom: 1px solid var(--bubble-line);
}

.control-section:last-child {
  border-bottom: 0;
}

.section-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 13px;
}

.section-index {
  color: var(--bubble-brand);
  font-family: "Noto Serif SC", "Songti SC", serif;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.section-head h2 {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.section-note {
  margin-left: auto;
  color: var(--bubble-subtle);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.mini-label {
  color: var(--bubble-muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.avatar-selected {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px;
  border: 1px solid var(--bubble-line);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.44);
}

.avatar-selected-art {
  position: relative;
  display: grid;
  width: 64px;
  height: 64px;
  flex: 0 0 auto;
  place-items: center;
  overflow: hidden;
  border: 1px solid rgba(0, 0, 0, 0.18);
  border-radius: 10px;
}

.avatar-selected-art img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-selected-empty {
  display: grid;
  width: 100%;
  height: 100%;
  place-items: center;
  background: rgba(255, 255, 255, 0.34);
  color: #3b4a5a;
}

.avatar-selected-loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(16, 17, 20, 0.46);
  color: #fff9f2;
}

.avatar-selected-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
}

.avatar-selected-copy b {
  overflow: hidden;
  color: var(--bubble-ink);
  font-size: 13px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avatar-selected-copy small {
  color: var(--bubble-subtle);
  font-size: 9px;
  line-height: 1.45;
}

.avatar-actions {
  display: flex;
  align-items: center;
  gap: 8px 10px;
  margin-top: 9px;
}

.avatar-picker-btn {
  width: auto;
  min-width: 0;
  min-height: 34px;
  flex: 1 1 0;
  font-size: 10px;
}

.avatar-actions .text-btn {
  flex: 0 0 auto;
}

.error-note .text-btn {
  margin-left: 4px;
}

.empty-note,
.error-note {
  margin: 8px 0 0;
  font-size: 10px;
  line-height: 1.6;
}

.empty-note {
  color: var(--bubble-subtle);
}

.error-note {
  color: #a33a26;
}

/* ── 配色 ───────────────────────────────────────────────────── */

.palette-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
}

.palette-card {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--bubble-line);
  border-radius: 9px;
  background: var(--bubble-card);
  color: var(--bubble-muted);
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease;
}

.palette-card:hover {
  border-color: var(--bubble-line-strong);
}

.palette-card.is-active {
  border-color: var(--bubble-brand);
  background: rgba(178, 58, 39, 0.045);
  color: var(--bubble-ink);
}

.palette-dots {
  display: flex;
  flex: 0 0 auto;
  gap: 2px;
}

.palette-dots i {
  width: 9px;
  height: 9px;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 999px;
}

.palette-card > span:last-child {
  overflow: hidden;
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.color-hint {
  margin: 12px 0 0;
  padding-top: 12px;
  border-top: 1px dashed var(--bubble-line);
  color: var(--bubble-subtle);
  font-size: 9px;
  line-height: 1.55;
}

.color-list {
  display: grid;
  gap: 0;
  margin-top: 6px;
}

.color-row {
  display: grid;
  gap: 3px;
  padding: 7px 0;
  border-bottom: 1px dashed var(--bubble-line);
  color: var(--bubble-muted);
  font-size: 10px;
}

.color-row:last-child {
  border-bottom: 0;
  padding-bottom: 2px;
}

.color-row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.color-control {
  display: flex;
  align-items: center;
  gap: 8px;
}

.color-control input[type="color"] {
  width: 30px;
  height: 24px;
  padding: 2px;
  border: 1px solid var(--bubble-line);
  border-radius: 6px;
  background: var(--bubble-card);
  cursor: pointer;
}

.color-control input[type="color"]:focus-visible {
  outline: 2px solid var(--bubble-brand);
  outline-offset: 2px;
}

.color-control code {
  min-width: 58px;
  color: var(--bubble-subtle);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 9px;
  text-align: right;
}

.alpha-value {
  min-width: 34px;
  color: var(--bubble-brand);
  font-size: 9px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  text-align: right;
}

.alpha-range {
  display: block;
  width: 100%;
  height: 24px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
}

.alpha-range::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    #b9aa99 var(--alpha-progress, 0%),
    #e5dccf var(--alpha-progress, 0%)
  );
}

.alpha-range::-webkit-slider-thumb {
  width: 14px;
  height: 14px;
  margin-top: -5px;
  border: 2px solid #fffdf7;
  border-radius: 50%;
  background: var(--bubble-brand);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.24);
  -webkit-appearance: none;
  appearance: none;
}

.alpha-range::-moz-range-track {
  height: 4px;
  border-radius: 999px;
  background: #e5dccf;
}

.alpha-range::-moz-range-progress {
  height: 4px;
  border-radius: 999px;
  background: #b9aa99;
}

.alpha-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: 2px solid #fffdf7;
  border-radius: 50%;
  background: var(--bubble-brand);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.24);
}

.alpha-range:focus-visible {
  outline: 2px solid var(--bubble-brand);
  outline-offset: 3px;
  border-radius: 999px;
}

/* ── 文字 ───────────────────────────────────────────────────── */

.field {
  margin-top: 14px;
}

.field:first-child {
  margin-top: 0;
}

.field-label,
.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 7px;
  color: var(--bubble-muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.field-label b {
  color: var(--bubble-subtle);
  font-weight: 500;
  letter-spacing: 0;
}

.field-value {
  color: var(--bubble-brand);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  letter-spacing: 0;
}

.field textarea {
  display: block;
  width: 100%;
  min-height: 76px;
  resize: vertical;
  padding: 10px 11px;
  border: 1px solid var(--bubble-line);
  border-radius: 9px;
  outline: 0;
  background: var(--bubble-card);
  color: var(--bubble-ink);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.65;
  transition: border-color 160ms ease, box-shadow 160ms ease;
}

.field textarea::placeholder {
  color: #b3a99a;
}

.field textarea:focus {
  border-color: var(--bubble-brand);
  box-shadow: 0 0 0 3px rgba(178, 58, 39, 0.12);
}

.font-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.font-card {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 7px 8px;
  border: 1px solid var(--bubble-line);
  border-radius: 9px;
  background: var(--bubble-card);
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease;
}

.font-card:hover {
  border-color: var(--bubble-line-strong);
}

.font-card.is-active {
  border-color: var(--bubble-brand);
  background: rgba(178, 58, 39, 0.045);
}

.font-sample {
  display: grid;
  width: 29px;
  height: 29px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 6px;
  background: #efe9dd;
  color: var(--bubble-ink);
  font-size: 17px;
  line-height: 1;
}

.font-name {
  display: block;
  overflow: hidden;
  color: var(--bubble-ink);
  font-size: 10px;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.font-latin {
  display: block;
  margin-top: 2px;
  color: var(--bubble-subtle);
  font-size: 8px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.weight-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.weight-chip {
  min-width: 34px;
  padding: 5px 7px;
  border: 1px solid var(--bubble-line);
  border-radius: 7px;
  background: var(--bubble-card);
  color: var(--bubble-muted);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease, color 160ms ease;
}

.weight-chip:hover {
  border-color: var(--bubble-line-strong);
}

.weight-chip.is-active {
  border-color: var(--bubble-ink);
  background: var(--bubble-ink);
  color: var(--bubble-paper);
}

.range-field {
  margin-top: 14px;
}

.range-field-tight {
  margin-top: 11px;
}

.range-field input[type="range"] {
  width: 100%;
  margin: 2px 0 0;
  accent-color: var(--bubble-brand);
  cursor: pointer;
}

.range-field input[type="range"]:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.field-hint {
  margin: 5px 0 0;
  color: var(--bubble-subtle);
  font-size: 9px;
  line-height: 1.55;
}

.segmented {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--bubble-line);
  border-radius: 8px;
  background: #efe9dd;
}

.segmented button {
  padding: 5px 11px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--bubble-muted);
  font-size: 10px;
  cursor: pointer;
  transition: background 160ms ease, color 160ms ease, box-shadow 160ms ease;
}

.segmented button.is-active {
  background: var(--bubble-card);
  color: var(--bubble-ink);
  box-shadow: 0 1px 2px rgba(44, 44, 44, 0.1);
}

/* ── 右侧预览 ───────────────────────────────────────────────── */

.bubble-preview-column {
  position: sticky;
  top: 76px;
  min-width: 0;
}

.preview-card {
  overflow: hidden;
  border: 1px solid var(--bubble-line);
  border-radius: 16px;
  background: #fbf8f1;
  box-shadow: 0 18px 52px rgba(44, 44, 44, 0.08);
}

.preview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--bubble-line);
  color: var(--bubble-muted);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.preview-bar em {
  margin-left: 5px;
  color: var(--bubble-subtle);
  font-style: normal;
  font-weight: 400;
}

.preview-bar > span:last-child {
  color: var(--bubble-brand);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}

.canvas-stage {
  position: relative;
  display: grid;
  min-height: 260px;
  place-items: center;
  padding: 22px;
  background-color: #101114;
  background-image:
    linear-gradient(45deg, #191b1e 25%, transparent 25%),
    linear-gradient(-45deg, #191b1e 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #191b1e 75%),
    linear-gradient(-45deg, transparent 75%, #191b1e 75%);
  background-position: 0 0, 0 12px, 12px -12px, -12px 0;
  background-size: 24px 24px;
}

.sticker-canvas {
  display: block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: min(58vh, 620px);
  border-radius: 4px;
  box-shadow: 0 14px 38px rgba(0, 0, 0, 0.28);
}

.canvas-status {
  position: absolute;
  top: 11px;
  left: 11px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 8px;
  border-radius: 999px;
  background: rgba(15, 16, 18, 0.78);
  color: #f4f1ea;
  font-size: 9px;
  letter-spacing: 0.04em;
  pointer-events: none;
}

.preview-foot {
  padding: 13px 14px 15px;
  border-top: 1px solid var(--bubble-line);
  background: var(--bubble-card);
}

.preview-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px 12px;
  color: var(--bubble-subtle);
  font-size: 9px;
}

.preview-meta b {
  color: var(--bubble-muted);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.export-block {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--bubble-line);
}

.export-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.export-hint {
  color: var(--bubble-subtle);
  font-size: 9px;
}

.size-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.size-card {
  min-width: 0;
  padding: 7px 6px;
  border: 1px solid var(--bubble-line);
  border-radius: 8px;
  background: #f7f1e5;
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease, box-shadow 160ms ease;
}

.size-card:hover {
  border-color: var(--bubble-line-strong);
}

.size-card.is-active {
  border-color: var(--bubble-brand);
  background: var(--bubble-card);
  box-shadow: inset 0 0 0 1px var(--bubble-brand);
}

.size-card b {
  display: block;
  overflow: hidden;
  color: var(--bubble-ink);
  font-size: 10px;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.size-card small {
  display: block;
  overflow: hidden;
  margin-top: 2px;
  color: var(--bubble-subtle);
  font-size: 8px;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.action-row {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.btn-primary,
.btn-secondary {
  display: inline-flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border-radius: 9px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease, transform 160ms ease;
}

.btn-primary {
  flex: 1.15;
  border: 1px solid #8f2d1f;
  background: var(--bubble-brand);
  color: #fff9f2;
  box-shadow: 0 2px 0 rgba(70, 17, 10, 0.18);
}

.btn-primary:hover:not(:disabled) {
  background: #9b3020;
}

.btn-secondary {
  flex: 1;
  border: 1px solid var(--bubble-line-strong);
  background: var(--bubble-card);
  color: #3b4a5a;
}

.btn-secondary:hover:not(:disabled) {
  border-color: var(--bubble-brand);
  color: var(--bubble-brand);
}

.btn-primary:active:not(:disabled),
.btn-secondary:active:not(:disabled) {
  transform: translateY(1px);
}

.btn-primary:disabled,
.btn-secondary:disabled {
  opacity: 0.55;
  cursor: wait;
}

.output-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 10px;
  margin-top: 9px;
  color: var(--bubble-subtle);
  font-size: 9px;
}

.output-meta b {
  color: var(--bubble-muted);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.estimate-state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.privacy-note {
  margin: 9px 4px 0;
  color: var(--bubble-subtle);
  font-size: 9px;
  line-height: 1.6;
  text-align: center;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.toast {
  position: fixed;
  bottom: 28px;
  left: 50%;
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 9px 14px;
  transform: translateX(-50%);
  border-radius: 999px;
  background: #2c2c2c;
  color: #f7f4ed;
  font-size: 11px;
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.24);
}

.toast.is-error {
  background: #8f2d1f;
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}

@media (max-width: 1080px) {
  .bubble-workspace {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 20px;
  }

  .control-section {
    padding-right: 16px;
    padding-left: 16px;
  }
}

@media (max-width: 900px) {
  .bubble-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
  }

  .bubble-head-side {
    align-items: flex-start;
    flex-direction: row;
    flex-wrap: wrap;
  }

  .bubble-workspace {
    grid-template-columns: minmax(0, 1fr);
  }

  .bubble-preview-column {
    position: static;
    order: -1;
  }

  .sticker-canvas {
    max-height: 52vh;
  }
}

@media (max-width: 560px) {
  .bubble-head h1 {
    font-size: 30px;
  }

  .bubble-lead {
    font-size: 11px;
  }

  .control-section {
    padding: 16px 14px 17px;
  }

  .palette-grid {
    gap: 5px;
  }

  .palette-card {
    padding: 7px 6px;
  }

  .palette-dots {
    display: none;
  }

  .font-grid {
    gap: 6px;
  }

  .size-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .canvas-stage {
    min-height: 190px;
    padding: 13px;
  }

  .sticker-canvas {
    max-height: 42vh;
  }

  .action-row {
    flex-direction: column;
  }

  .btn-primary,
  .btn-secondary {
    flex: none;
    width: 100%;
  }

  .avatar-actions .avatar-picker-btn {
    width: auto;
    flex: 1 1 0;
  }

  .toast {
    right: 12px;
    bottom: 16px;
    left: 12px;
    justify-content: center;
    transform: none;
  }

  .toast-enter-from,
  .toast-leave-to {
    transform: translateY(8px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }

  .font-card,
  .size-card,
  .btn-primary,
  .btn-secondary,
  .toast-enter-active,
  .toast-leave-active {
    transition: none;
  }
}
</style>
