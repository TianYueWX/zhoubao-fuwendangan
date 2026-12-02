/* ================================================================
 * src/tools/bubble/fonts.ts
 *
 * 按需加载表情包可用的 Google Fonts。站点本身的报头只加载了
 * Noto Serif SC，所以这里单独注入一份，并在绘制前用
 * document.fonts.load 等目标字重真正就绪。
 * ================================================================ */

import { effectiveWeight, type BubbleFont } from "./model";

const BUBBLE_FONT_HREF =
  "https://fonts.googleapis.com/css2"
  + "?family=Noto+Sans+SC:wght@300;400;500;600;700;800;900"
  + "&family=Noto+Serif+SC:wght@300;400;500;600;700;800;900"
  + "&family=ZCOOL+KuaiLe"
  + "&family=Ma+Shan+Zheng"
  + "&display=swap";

let loader: Promise<void> | null = null;

function loadLink(): Promise<void> {
  return new Promise((resolve) => {
    const existing = document.getElementById(
      "bubble-google-fonts",
    ) as HTMLLinkElement | null;

    if (existing) {
      // HMR 或重复进入时链接可能已经在加载；等字体表就绪即可。
      if (!document.fonts) {
        resolve();
        return;
      }
      void document.fonts.ready.then(
        () => resolve(),
        () => resolve(),
      );
      return;
    }

    const link = document.createElement("link");
    link.id = "bubble-google-fonts";
    link.rel = "stylesheet";
    link.href = BUBBLE_FONT_HREF;

    let settled = false;
    let timer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) window.clearTimeout(timer);
      resolve();
    };

    timer = window.setTimeout(finish, 7_000);
    link.onload = finish;
    link.onerror = finish;
    document.head.appendChild(link);
  });
}

export function ensureBubbleFonts(): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  if (!loader) loader = loadLink();
  return loader;
}

/**
 * 等某款字体的某个字重、某段文字所需字形就绪。
 * 加载失败不抛错：Canvas 会自然回退到系统字体，页面不应因此卡住。
 */
export async function prepareBubbleFont(
  font: BubbleFont,
  weight: number,
  text: string,
): Promise<void> {
  await ensureBubbleFonts();
  if (typeof document === "undefined" || !document.fonts) return;

  const effective = effectiveWeight(font, weight);
  try {
    await document.fonts.load(
      `${effective} 48px "${font.cssFamily}"`,
      text || "字",
    );
  } catch {
    // 字体缺失时保留系统回退，不让预览/导出失败。
  }

  try {
    await document.fonts.ready;
  } catch {
    // 同上。
  }
}
