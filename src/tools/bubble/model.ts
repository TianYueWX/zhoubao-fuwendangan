/* ================================================================
 * src/tools/bubble/model.ts
 *
 * 聊天泡泡的纯数据与几何计算：不读网络、不碰 DOM，
 * 只接收一个已经设置好字体的 2D context 来量文字。
 *
 * 设计坐标以 2048 为基准：
 *   头像 380 + 间隙 68 + 气泡 1600 = 2048
 * 导出时只按长边缩放，所以预览和导出共用同一套 layout。
 * ================================================================ */

export type BubbleFontId = "sans" | "serif" | "kuai" | "brush";
export type BubbleWidthMode = "fixed" | "fit";
export type BubbleExportSizeId = "wechat" | "standard" | "large" | "xl";
export type BubbleColorKey =
  | "backgroundColor"
  | "bubbleColor"
  | "textColor"
  | "avatarBackground";

export interface BubbleFont {
  id: BubbleFontId;
  label: string;
  /** Google Fonts 里的正式 family 名，用于 document.fonts.load */
  cssFamily: string;
  /** 实际绘制时的 CSS font-family 栈 */
  family: string;
  weights: readonly number[];
}

export interface BubblePalette {
  id: "dark" | "light" | "clear";
  label: string;
  backgroundColor: string;
  bubbleColor: string;
  textColor: string;
  avatarBackground: string;
  transparent: boolean;
}

export interface BubbleExportSize {
  id: BubbleExportSizeId;
  label: string;
  detail: string;
  /** 导出 PNG 的长边像素 */
  longEdge: number;
}

export interface BubbleSpec {
  text: string;
  backgroundColor: string;
  bubbleColor: string;
  textColor: string;
  avatarBackground: string;
  transparent: boolean;
  fontId: BubbleFontId;
  fontWeight: number;
  fontSize: number;
  widthMode: BubbleWidthMode;
  /** 固定宽度，或「适应文字」时的最大宽度 */
  bubbleWidth: number;
  /** 有底色时的外留白；透明背景强制为 0 */
  margin: number;
}

export interface ChatBubblePreset {
  id: string;
  name: string;
  avatar_url: string;
  sort_order: number;
  is_active: boolean;
}

export interface BubbleLayout {
  width: number;
  height: number;
  margin: number;
  contentWidth: number;
  contentHeight: number;
  avatar: { x: number; y: number; size: number; radius: number };
  bubble: { x: number; y: number; width: number; height: number; radius: number };
  tail: {
    baseTop: readonly [number, number];
    tip: readonly [number, number];
    baseBottom: readonly [number, number];
  };
  text: { x: number; y: number; lineHeight: number };
  lines: string[];
  font: string;
  fontSize: number;
}

export const BUBBLE_DESIGN = {
  avatarSize: 380,
  avatarRadius: 34,
  gap: 68,
  bubbleRadius: 48,
  paddingX: 96,
  paddingY: 52,
  bubbleMinWidth: 600,
  bubbleMaxWidth: 1800,
  bubbleDefaultWidth: 1600,
  fontSizeMin: 120,
  fontSizeMax: 360,
  fontSizeDefault: 230,
  lineHeight: 1.2,
  marginMin: 0,
  marginMax: 80,
  marginDefault: 24,
  previewMaxWidth: 1400,
  tailWidth: 58,
  tailHeight: 90,
} as const;

export const DEFAULT_TEXT = "你也是区吗？";

export const BUBBLE_FONTS: readonly BubbleFont[] = [
  {
    id: "sans",
    label: "思源黑体",
    cssFamily: "Noto Sans SC",
    family: '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
    weights: [300, 400, 500, 600, 700, 800, 900],
  },
  {
    id: "serif",
    label: "思源宋体",
    cssFamily: "Noto Serif SC",
    family: '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif',
    weights: [300, 400, 500, 600, 700, 800, 900],
  },
  {
    id: "kuai",
    label: "站酷快乐体",
    cssFamily: "ZCOOL KuaiLe",
    family: '"ZCOOL KuaiLe", "Noto Sans SC", sans-serif',
    weights: [400],
  },
  {
    id: "brush",
    label: "马善政毛笔",
    cssFamily: "Ma Shan Zheng",
    family: '"Ma Shan Zheng", "Noto Serif SC", serif',
    weights: [400],
  },
];

export const BUBBLE_PALETTES: readonly BubblePalette[] = [
  {
    id: "dark",
    label: "暗色聊天",
    backgroundColor: "#000000",
    bubbleColor: "#272A2E",
    textColor: "#FFFFFF",
    avatarBackground: "#25272B",
    transparent: false,
  },
  {
    id: "light",
    label: "浅色聊天",
    backgroundColor: "#F4F1EA",
    bubbleColor: "#FFFFFF",
    textColor: "#2C2C2C",
    avatarBackground: "#E7E0D2",
    transparent: false,
  },
  {
    id: "clear",
    label: "透明底",
    backgroundColor: "#101114",
    bubbleColor: "#272A2E",
    textColor: "#FFFFFF",
    avatarBackground: "#25272B",
    transparent: true,
  },
];

export const BUBBLE_EXPORT_SIZES: readonly BubbleExportSize[] = [
  { id: "wechat", label: "微信 240", detail: "聊天小图", longEdge: 240 },
  { id: "standard", label: "标准 512", detail: "日常分享", longEdge: 512 },
  { id: "large", label: "大图 1024", detail: "高清导出", longEdge: 1024 },
  { id: "xl", label: "特大 2048", detail: "大屏 / 印刷", longEdge: 2048 },
];

const DEFAULT_PALETTE = BUBBLE_PALETTES[0]!;

/* ── 小工具函数 ─────────────────────────────────────────────── */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function bubbleFont(id: string): BubbleFont {
  return BUBBLE_FONTS.find((font) => font.id === id) ?? BUBBLE_FONTS[0]!;
}

export function effectiveWeight(font: BubbleFont, weight: number): number {
  return font.weights.includes(weight) ? weight : (font.weights[0] ?? 400);
}

export function createDefaultSpec(): BubbleSpec {
  return {
    text: DEFAULT_TEXT,
    backgroundColor: DEFAULT_PALETTE.backgroundColor,
    bubbleColor: DEFAULT_PALETTE.bubbleColor,
    textColor: DEFAULT_PALETTE.textColor,
    avatarBackground: DEFAULT_PALETTE.avatarBackground,
    transparent: DEFAULT_PALETTE.transparent,
    fontId: "sans",
    fontWeight: 700,
    fontSize: BUBBLE_DESIGN.fontSizeDefault,
    widthMode: "fixed",
    bubbleWidth: BUBBLE_DESIGN.bubbleDefaultWidth,
    margin: BUBBLE_DESIGN.marginDefault,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 把 #rgb / #rrggbb 转成带透明度的 rgba；用于占位剪影。 */
export function hexToRgba(hex: string, alpha: number): string {
  const value = hex.trim().replace(/^#/, "");
  const full = value.length === 3
    ? value.split("").map((char) => char + char).join("")
    : value;
  if (!/^[0-9a-f]{6}$/i.test(full)) return `rgba(255, 255, 255, ${alpha})`;
  const int = Number.parseInt(full, 16);
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* ── 文本换行 ───────────────────────────────────────────────── */

const TOKEN_RE =
  /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]|[^\s\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]+|\s+/g;

function tokenizeParagraph(text: string): string[] {
  return text.match(TOKEN_RE) ?? [];
}

/**
 * 按绘制的实际字宽换行：中文/全角标点逐字断，英文按单词断，
 * 超长单词再按字符断。手动换行会保留为空行。
 */
export function wrapStickerText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const limit = Math.max(1, maxWidth);
  const paragraphs = text.replace(/\r/g, "").split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const tokens = tokenizeParagraph(paragraph);
    if (tokens.length === 0) {
      lines.push("");
      continue;
    }

    let line = "";
    for (const token of tokens) {
      if (/^\s+$/.test(token)) {
        if (line && !line.endsWith(" ")) line += " ";
        continue;
      }

      const candidate = line ? line + token : token;
      if (ctx.measureText(candidate).width <= limit) {
        line = candidate;
        continue;
      }

      if (line) {
        lines.push(line.trimEnd());
        line = "";
      }

      if (ctx.measureText(token).width <= limit) {
        line = token;
        continue;
      }

      // 超长单词/连续符号：按字符硬断，保证不溢出气泡。
      for (const char of Array.from(token)) {
        const next = line + char;
        if (line && ctx.measureText(next).width > limit) {
          lines.push(line);
          line = char;
        } else {
          line = next;
        }
      }
    }

    lines.push(line.trimEnd());
  }

  return lines.length ? lines : [""];
}

/* ── 布局 ───────────────────────────────────────────────────── */

export function layoutSticker(
  ctx: CanvasRenderingContext2D,
  spec: BubbleSpec,
): BubbleLayout {
  const font = bubbleFont(spec.fontId);
  const weight = effectiveWeight(font, spec.fontWeight);
  const fontSize = clamp(
    Math.round(spec.fontSize),
    BUBBLE_DESIGN.fontSizeMin,
    BUBBLE_DESIGN.fontSizeMax,
  );
  const fontSpec = `${weight} ${fontSize}px ${font.family}`;
  ctx.font = fontSpec;

  const maxBubbleWidth = clamp(
    Math.round(spec.bubbleWidth),
    BUBBLE_DESIGN.bubbleMinWidth,
    BUBBLE_DESIGN.bubbleMaxWidth,
  );
  const maxTextWidth = Math.max(
    80,
    maxBubbleWidth - BUBBLE_DESIGN.paddingX * 2,
  );
  const lines = wrapStickerText(ctx, spec.text, maxTextWidth);
  const measuredTextWidth = Math.max(
    0,
    ...lines.map((line) => ctx.measureText(line).width),
  );

  const bubbleWidth = spec.widthMode === "fit"
    ? clamp(
        Math.ceil(measuredTextWidth + BUBBLE_DESIGN.paddingX * 2),
        BUBBLE_DESIGN.bubbleMinWidth,
        maxBubbleWidth,
      )
    : maxBubbleWidth;

  const lineHeight = Math.round(fontSize * BUBBLE_DESIGN.lineHeight);
  const textHeight = lines.length * lineHeight;
  const bubbleHeight = Math.max(
    BUBBLE_DESIGN.avatarSize,
    textHeight + BUBBLE_DESIGN.paddingY * 2,
  );
  const contentWidth = BUBBLE_DESIGN.avatarSize + BUBBLE_DESIGN.gap + bubbleWidth;
  const contentHeight = Math.max(BUBBLE_DESIGN.avatarSize, bubbleHeight);
  const margin = spec.transparent
    ? 0
    : clamp(
        Math.round(spec.margin),
        BUBBLE_DESIGN.marginMin,
        BUBBLE_DESIGN.marginMax,
      );

  const avatarY = margin + Math.round((contentHeight - BUBBLE_DESIGN.avatarSize) / 2);
  const bubbleX = margin + BUBBLE_DESIGN.avatarSize + BUBBLE_DESIGN.gap;
  const bubbleY = margin + Math.round((contentHeight - bubbleHeight) / 2);
  const bubbleCenterY = bubbleY + bubbleHeight / 2;
  const tailBaseX = bubbleX + 2;

  return {
    width: contentWidth + margin * 2,
    height: contentHeight + margin * 2,
    margin,
    contentWidth,
    contentHeight,
    avatar: {
      x: margin,
      y: avatarY,
      size: BUBBLE_DESIGN.avatarSize,
      radius: BUBBLE_DESIGN.avatarRadius,
    },
    bubble: {
      x: bubbleX,
      y: bubbleY,
      width: bubbleWidth,
      height: bubbleHeight,
      radius: BUBBLE_DESIGN.bubbleRadius,
    },
    tail: {
      baseTop: [tailBaseX, bubbleCenterY - BUBBLE_DESIGN.tailHeight / 2],
      tip: [bubbleX - BUBBLE_DESIGN.tailWidth, bubbleCenterY],
      baseBottom: [tailBaseX, bubbleCenterY + BUBBLE_DESIGN.tailHeight / 2],
    },
    text: {
      x: bubbleX + bubbleWidth / 2,
      y: bubbleY + bubbleHeight / 2,
      lineHeight,
    },
    lines,
    font: fontSpec,
    fontSize,
  };
}
