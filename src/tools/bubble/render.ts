/* ================================================================
 * src/tools/bubble/render.ts
 *
 * 聊天泡泡的 Canvas 绘制与 PNG 编码。
 * 预览和导出走同一个 paintSticker，只是 scale 不同。
 * ================================================================ */

import {
  colorAlpha,
  hexToRgba,
  layoutSticker,
  type BubbleLayout,
  type BubbleSpec,
} from "./model";

export interface RenderedSticker {
  blob: Blob;
  width: number;
  height: number;
  layout: BubbleLayout;
}

export function loadBubbleImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (!url) {
      reject(new Error("图片地址为空"));
      return;
    }

    const image = new Image();
    if (/^https?:\/\//i.test(url)) image.crossOrigin = "anonymous";
    image.decoding = "async";

    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("图片加载超时，请重试"));
    }, 15_000);

    image.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      reject(new Error("图片加载失败，请换一张试试"));
    };

    image.src = url;
  });
}

function roundedRectSubpath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  roundedRectSubpath(ctx, x, y, width, height, radius);
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) return;

  const cover = Math.max(width / naturalWidth, height / naturalHeight);
  const sourceWidth = width / cover;
  const sourceHeight = height / cover;
  const sourceX = (naturalWidth - sourceWidth) / 2;
  const sourceY = (naturalHeight - sourceHeight) / 2;

  ctx.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    x,
    y,
    width,
    height,
  );
}

/** 没有头像时画一只极简熊影，避免预览出现空白。 */
function drawAvatarPlaceholder(
  ctx: CanvasRenderingContext2D,
  spec: BubbleSpec,
  x: number,
  y: number,
  size: number,
): void {
  const cx = x + size / 2;
  const color = hexToRgba(spec.textColor, 0.18);
  ctx.fillStyle = color;

  // 耳朵
  ctx.beginPath();
  ctx.arc(cx - size * 0.165, y + size * 0.31, size * 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + size * 0.165, y + size * 0.31, size * 0.075, 0, Math.PI * 2);
  ctx.fill();

  // 身体
  ctx.beginPath();
  ctx.ellipse(cx, y + size * 0.84, size * 0.3, size * 0.21, 0, 0, Math.PI * 2);
  ctx.fill();

  // 头
  ctx.beginPath();
  ctx.arc(cx, y + size * 0.47, size * 0.205, 0, Math.PI * 2);
  ctx.fill();

  // 眼睛用头像底色「挖」出来；底色全透明时退回到浅色墨点。
  ctx.fillStyle = colorAlpha(spec.avatarBackground) > 0.05
    ? hexToRgba(spec.avatarBackground)
    : hexToRgba(spec.textColor, 0.42);
  ctx.beginPath();
  ctx.ellipse(cx - size * 0.072, y + size * 0.455, size * 0.018, size * 0.038, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + size * 0.072, y + size * 0.455, size * 0.018, size * 0.038, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function paintSticker(
  canvas: HTMLCanvasElement,
  spec: BubbleSpec,
  image: HTMLImageElement | null,
  layout: BubbleLayout,
  scale = 1,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  canvas.width = Math.max(1, Math.round(layout.width * safeScale));
  canvas.height = Math.max(1, Math.round(layout.height * safeScale));

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(safeScale, safeScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (colorAlpha(spec.backgroundColor) > 0) {
    ctx.fillStyle = hexToRgba(spec.backgroundColor);
    ctx.fillRect(0, 0, layout.width, layout.height);
  }

  /*
   * 尾巴和气泡放在同一条路径里一次 fill：
   * 半透明气泡不会在接缝处叠出更深的一条边。
   * 尾巴按 baseTop → baseBottom → tip 绕向，和圆角矩形同向。
   */
  if (colorAlpha(spec.bubbleColor) > 0) {
    ctx.beginPath();
    ctx.moveTo(layout.tail.baseTop[0], layout.tail.baseTop[1]);
    ctx.lineTo(layout.tail.baseBottom[0], layout.tail.baseBottom[1]);
    ctx.lineTo(layout.tail.tip[0], layout.tail.tip[1]);
    ctx.closePath();
    roundedRectSubpath(
      ctx,
      layout.bubble.x,
      layout.bubble.y,
      layout.bubble.width,
      layout.bubble.height,
      layout.bubble.radius,
    );
    ctx.fillStyle = hexToRgba(spec.bubbleColor);
    ctx.fill();
  }

  // 头像：圆角裁剪 + cover。
  ctx.save();
  roundedRectPath(
    ctx,
    layout.avatar.x,
    layout.avatar.y,
    layout.avatar.size,
    layout.avatar.size,
    layout.avatar.radius,
  );
  ctx.clip();
  ctx.fillStyle = hexToRgba(spec.avatarBackground);
  ctx.fillRect(
    layout.avatar.x,
    layout.avatar.y,
    layout.avatar.size,
    layout.avatar.size,
  );

  if (image) {
    drawImageCover(
      ctx,
      image,
      layout.avatar.x,
      layout.avatar.y,
      layout.avatar.size,
      layout.avatar.size,
    );
  } else {
    drawAvatarPlaceholder(
      ctx,
      spec,
      layout.avatar.x,
      layout.avatar.y,
      layout.avatar.size,
    );
  }
  ctx.restore();

  // 文字：垂直居中，逐行画；空行保留行高。
  ctx.fillStyle = hexToRgba(spec.textColor);
  ctx.font = layout.font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const startY = layout.text.y
    - ((layout.lines.length - 1) * layout.text.lineHeight) / 2;
  for (let index = 0; index < layout.lines.length; index += 1) {
    ctx.fillText(
      layout.lines[index] ?? "",
      layout.text.x,
      startY + index * layout.text.lineHeight,
    );
  }
}

export function renderStickerToCanvas(
  spec: BubbleSpec,
  image: HTMLImageElement | null,
  longEdge: number,
): { canvas: HTMLCanvasElement; layout: BubbleLayout } {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器不支持 Canvas");

  const layout = layoutSticker(ctx, spec);
  const scale = Math.max(0.01, longEdge / Math.max(layout.width, layout.height, 1));
  paintSticker(canvas, spec, image, layout, scale);

  return { canvas, layout };
}

export async function renderStickerBlob(
  spec: BubbleSpec,
  image: HTMLImageElement | null,
  longEdge: number,
): Promise<RenderedSticker> {
  const { canvas, layout } = renderStickerToCanvas(spec, image, longEdge);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (value) => {
        if (value) resolve(value);
        else reject(new Error("PNG 编码失败，请重试"));
      },
      "image/png",
    );
  });

  return {
    blob,
    width: canvas.width,
    height: canvas.height,
    layout,
  };
}
