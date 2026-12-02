<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { Check, LoaderCircle, Move, RotateCcw, X } from "@lucide/vue";
import { clamp } from "@/tools/bubble/model";
import { loadBubbleImage } from "@/tools/bubble/render";

const props = defineProps<{
  open: boolean;
  src: string;
}>();

const emit = defineEmits<{
  (event: "close"): void;
  (event: "apply", dataUrl: string): void;
}>();

const FRAME = 320;
const OUTPUT = 1024;

const canvasRef = ref<HTMLCanvasElement | null>(null);
const closeButtonRef = ref<HTMLButtonElement | null>(null);
const image = shallowRef<HTMLImageElement | null>(null);
const loading = ref(false);
const error = ref("");
const zoom = ref(1);
const offsetX = ref(0);
const offsetY = ref(0);
const dragging = ref(false);

let dragState: {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  scale: number;
} | null = null;
let loadSeq = 0;
let previousOverflow = "";

function coverScale(source: HTMLImageElement): number {
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  if (!width || !height) return 1;
  return Math.max(FRAME / width, FRAME / height);
}

function drawCheckerboard(ctx: CanvasRenderingContext2D): void {
  const cell = 16;
  for (let y = 0; y < FRAME; y += cell) {
    for (let x = 0; x < FRAME; x += cell) {
      ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? "#26282c" : "#1c1e21";
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

function draw(): void {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, FRAME * 2, FRAME * 2);
  ctx.save();
  ctx.scale(2, 2);
  drawCheckerboard(ctx);

  const source = image.value;
  if (source) {
    const scale = coverScale(source) * zoom.value;
    const width = (source.naturalWidth || source.width) * scale;
    const height = (source.naturalHeight || source.height) * scale;
    const x = FRAME / 2 - width / 2 + offsetX.value;
    const y = FRAME / 2 - height / 2 + offsetY.value;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, x, y, width, height);
  }
  ctx.restore();
}

function maxOffset(): { x: number; y: number } {
  const source = image.value;
  if (!source) return { x: 0, y: 0 };
  const scale = coverScale(source) * zoom.value;
  return {
    x: Math.max(
      0,
      ((source.naturalWidth || source.width) * scale - FRAME) / 2,
    ),
    y: Math.max(
      0,
      ((source.naturalHeight || source.height) * scale - FRAME) / 2,
    ),
  };
}

function clampOffsets(): void {
  const max = maxOffset();
  offsetX.value = clamp(offsetX.value, -max.x, max.x);
  offsetY.value = clamp(offsetY.value, -max.y, max.y);
}

function resetTransform(): void {
  zoom.value = 1;
  offsetX.value = 0;
  offsetY.value = 0;
  draw();
}

function onZoomInput(): void {
  clampOffsets();
  draw();
}

async function loadSource(): Promise<void> {
  const seq = ++loadSeq;
  image.value = null;
  error.value = "";
  loading.value = true;
  resetTransform();
  await nextTick();

  if (!props.src) {
    loading.value = false;
    error.value = "没有拿到图片，请重新选择。";
    return;
  }

  try {
    const loaded = await loadBubbleImage(props.src);
    if (seq !== loadSeq) return;
    image.value = loaded;
    loading.value = false;
    await nextTick();
    draw();
  } catch (cause) {
    if (seq !== loadSeq) return;
    loading.value = false;
    error.value = cause instanceof Error ? cause.message : "图片读取失败";
  }
}

function close(): void {
  loadSeq += 1;
  emit("close");
}

function apply(): void {
  const source = image.value;
  if (!source) return;

  try {
    const output = document.createElement("canvas");
    output.width = OUTPUT;
    output.height = OUTPUT;
    const ctx = output.getContext("2d");
    if (!ctx) throw new Error("无法创建裁切画布");

    const factor = OUTPUT / FRAME;
    ctx.scale(factor, factor);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const scale = coverScale(source) * zoom.value;
    const width = (source.naturalWidth || source.width) * scale;
    const height = (source.naturalHeight || source.height) * scale;
    const x = FRAME / 2 - width / 2 + offsetX.value;
    const y = FRAME / 2 - height / 2 + offsetY.value;
    ctx.drawImage(source, x, y, width, height);

    emit("apply", output.toDataURL("image/png"));
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "裁切失败，请重试";
  }
}

function onPointerDown(event: PointerEvent): void {
  if (!image.value || !canvasRef.value) return;
  event.preventDefault();
  const rect = canvasRef.value.getBoundingClientRect();
  if (!rect.width) return;

  dragging.value = true;
  dragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    originX: offsetX.value,
    originY: offsetY.value,
    scale: FRAME / rect.width,
  };
  canvasRef.value.setPointerCapture(event.pointerId);
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value || !dragState || dragState.pointerId !== event.pointerId) {
    return;
  }
  offsetX.value = dragState.originX
    + (event.clientX - dragState.startX) * dragState.scale;
  offsetY.value = dragState.originY
    + (event.clientY - dragState.startY) * dragState.scale;
  clampOffsets();
  draw();
}

function releasePointer(event: PointerEvent): void {
  if (!dragState || dragState.pointerId !== event.pointerId) return;
  dragging.value = false;
  dragState = null;
  try {
    canvasRef.value?.releasePointerCapture(event.pointerId);
  } catch {
    // 指针可能已经被浏览器释放。
  }
}

function onWheel(event: WheelEvent): void {
  if (!image.value) return;
  event.preventDefault();
  const next = zoom.value + (event.deltaY > 0 ? -0.08 : 0.08);
  zoom.value = clamp(Number(next.toFixed(2)), 1, 3);
  clampOffsets();
  draw();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape" && props.open) {
    event.preventDefault();
    close();
  }
}

watch(
  () => [props.open, props.src] as const,
  ([open]) => {
    if (open) {
      void loadSource();
      void nextTick(() => closeButtonRef.value?.focus());
    } else {
      loadSeq += 1;
      image.value = null;
      loading.value = false;
      error.value = "";
    }
  },
  { immediate: true },
);

watch(
  () => props.open,
  (open) => {
    if (typeof document === "undefined") return;
    if (open) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = previousOverflow;
    }
  },
  { immediate: true },
);

onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  draw();
});

onBeforeUnmount(() => {
  loadSeq += 1;
  window.removeEventListener("keydown", onKeydown);
  if (typeof document !== "undefined") {
    document.body.style.overflow = previousOverflow;
  }
});
</script>

<template>
  <Teleport to="body">
    <Transition name="crop-fade">
      <div
        v-if="open"
        class="crop-backdrop"
        role="presentation"
        @click.self="close"
      >
        <section
          class="crop-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="crop-dialog-title"
        >
          <header class="crop-head">
            <div>
              <p class="crop-kicker">AVATAR · CROP</p>
              <h2 id="crop-dialog-title" class="font-display">裁切头像</h2>
            </div>
            <button
              ref="closeButtonRef"
              type="button"
              class="icon-btn"
              aria-label="关闭裁切窗口"
              @click="close"
            >
              <X :size="18" aria-hidden="true" />
            </button>
          </header>

          <div class="crop-stage" :class="{ 'is-dragging': dragging }">
            <canvas
              ref="canvasRef"
              class="crop-canvas"
              width="640"
              height="640"
              aria-label="头像裁切预览，拖动调整位置"
              @pointerdown="onPointerDown"
              @pointermove="onPointerMove"
              @pointerup="releasePointer"
              @pointercancel="releasePointer"
              @wheel.prevent="onWheel"
            />

            <div v-if="loading" class="crop-overlay">
              <LoaderCircle class="spin" :size="20" aria-hidden="true" />
              <span>读取图片…</span>
            </div>
            <div v-else-if="error" class="crop-overlay crop-overlay-error">
              <span>{{ error }}</span>
            </div>
          </div>

          <div class="crop-controls">
            <div class="crop-zoom-head">
              <span>缩放</span>
              <b>{{ Math.round(zoom * 100) }}%</b>
            </div>
            <div class="crop-zoom-row">
              <input
                v-model.number="zoom"
                type="range"
                min="1"
                max="3"
                step="0.01"
                aria-label="头像缩放"
                @input="onZoomInput"
              />
              <button type="button" class="crop-reset" @click="resetTransform">
                <RotateCcw :size="14" aria-hidden="true" />
                复位
              </button>
            </div>
          </div>

          <p class="crop-hint">
            <Move :size="14" aria-hidden="true" />
            拖动调整位置，滚轮或滑块缩放。头像会按正方形居中裁切。
          </p>

          <footer class="crop-footer">
            <button type="button" class="btn-ghost" @click="close">取消</button>
            <button
              type="button"
              class="btn-crop-apply"
              :disabled="!image || loading"
              @click="apply"
            >
              <Check :size="16" aria-hidden="true" />
              使用这张头像
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.crop-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(14, 15, 17, 0.72);
  backdrop-filter: blur(6px);
}

.crop-dialog {
  width: min(420px, 100%);
  max-height: calc(100dvh - 40px);
  overflow: auto;
  padding: 18px;
  border: 1px solid rgba(44, 44, 44, 0.16);
  border-radius: 20px;
  background: #f7f4ed;
  color: #2c2c2c;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.34);
}

.crop-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.crop-kicker {
  margin: 0 0 2px;
  color: #8a8174;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.22em;
}

.crop-head h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
}

.icon-btn {
  display: inline-grid;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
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

.crop-stage {
  position: relative;
  width: 100%;
  max-width: 320px;
  margin: 0 auto;
  overflow: hidden;
  border: 1px solid rgba(44, 44, 44, 0.22);
  border-radius: 16px;
  background: #1c1e21;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.04);
}

.crop-canvas {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  cursor: grab;
  touch-action: none;
}

.crop-stage.is-dragging .crop-canvas {
  cursor: grabbing;
}

.crop-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  gap: 8px;
  align-content: center;
  padding: 20px;
  background: rgba(20, 21, 23, 0.76);
  color: #f4f1ea;
  font-size: 12px;
  text-align: center;
}

.crop-overlay-error {
  color: #ffd8c9;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.crop-controls {
  margin-top: 14px;
}

.crop-zoom-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.crop-zoom-head b {
  color: #b23a27;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.crop-zoom-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.crop-zoom-row input[type="range"] {
  flex: 1;
  min-width: 0;
  accent-color: #b23a27;
}

.crop-reset {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
  padding: 6px 9px;
  border: 1px solid rgba(44, 44, 44, 0.16);
  border-radius: 8px;
  background: #fffdf7;
  color: #3b4a5a;
  font-size: 11px;
  cursor: pointer;
}

.crop-reset:hover {
  border-color: rgba(178, 58, 39, 0.4);
  color: #b23a27;
}

.crop-hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 10px 0 0;
  color: #6f675c;
  font-size: 11px;
  line-height: 1.6;
}

.crop-hint svg {
  flex: 0 0 auto;
  margin-top: 3px;
}

.crop-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(44, 44, 44, 0.1);
}

.btn-ghost,
.btn-crop-apply {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.btn-ghost {
  border: 1px solid rgba(44, 44, 44, 0.16);
  background: #fffdf7;
  color: #3b4a5a;
}

.btn-ghost:hover {
  background: #efe9dd;
}

.btn-crop-apply {
  border: 1px solid #8f2d1f;
  background: #b23a27;
  color: #fff9f2;
  box-shadow: 0 2px 0 rgba(70, 17, 10, 0.18);
}

.btn-crop-apply:hover {
  background: #9b3020;
}

.btn-crop-apply:disabled {
  border-color: #b9b0a2;
  background: #cfc6b8;
  box-shadow: none;
  cursor: not-allowed;
}

:focus-visible {
  outline: 2px solid #b23a27;
  outline-offset: 2px;
}

.crop-fade-enter-active,
.crop-fade-leave-active {
  transition: opacity 180ms ease;
}

.crop-fade-enter-active .crop-dialog,
.crop-fade-leave-active .crop-dialog {
  transition: transform 180ms ease;
}

.crop-fade-enter-from,
.crop-fade-leave-to {
  opacity: 0;
}

.crop-fade-enter-from .crop-dialog,
.crop-fade-leave-to .crop-dialog {
  transform: translateY(8px) scale(0.985);
}

@media (max-width: 420px) {
  .crop-backdrop {
    padding: 12px;
  }

  .crop-dialog {
    padding: 14px;
    border-radius: 16px;
  }
}
</style>
