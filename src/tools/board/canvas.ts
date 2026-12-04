/* ================================================================
 * src/tools/board/canvas.ts
 *
 * 白板的 Excalidraw React 岛。
 *
 * 为什么不写成 .tsx：
 *   本项目 tsconfig 的 jsx 是 preserve，加 .tsx 会牵动 vue-tsc 的
 *   编译范围；用 createElement 手写这一个入口，代价更小、边界更清楚。
 * ============================================================== */

import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  Excalidraw,
  serializeAsJSON,
} from '@excalidraw/excalidraw';
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
} from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import '@excalidraw/excalidraw/index.css';
import { imageProxyUrl } from '@/components/carddex/imageCache';
import { insertBoardCard, insertBoardNote } from './insert';
import type { BoardCardItem } from './pool';

export interface BoardCanvasOptions {
  /** 已保存的 serializeAsJSON 字符串，null 表示空白新盘 */
  doc: string | null;
  /** SW 缓存是否可用；false 时把存量代理地址还原成远程地址 */
  proxyReady: boolean;
  onSave: (json: string) => void;
  onReady?: () => void;
}

interface BoardDocShape {
  elements?: ExcalidrawElement[];
  appState?: Partial<AppState>;
  files?: BinaryFiles;
}

function parseDoc(json: string | null): BoardDocShape {
  if (!json) return {};
  try {
    const data = JSON.parse(json) as BoardDocShape;
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

/** 存量代理地址 → 当前环境可用的地址。 */
function resolveStoredUrl(url: string, proxyReady: boolean): string {
  if (!url || !url.includes('__card_image__')) return url;
  try {
    const parsed = new URL(url, window.location.href);
    const remote = parsed.searchParams.get('url');
    if (!remote) return url;
    return proxyReady ? imageProxyUrl(remote) : remote;
  } catch {
    return url;
  }
}

function resolveFiles(
  files: BinaryFiles | undefined,
  proxyReady: boolean,
): BinaryFiles {
  if (!files) return {};
  const next: BinaryFiles = {};
  for (const [id, file] of Object.entries(files)) {
    next[id] = {
      ...file,
      dataURL: resolveStoredUrl(file.dataURL, proxyReady) as typeof file.dataURL,
    };
  }
  return next;
}

function warmImage(url: string, timeoutMs = 25000): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      window.clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    // 优先抢在卡池缩略图前面，点卡后尽快出图。
    img.fetchPriority = 'high';
    img.src = url;
  });
}

export class BoardCanvas {
  private root: Root;
  private api: ExcalidrawImperativeAPI | null = null;
  private timer: number | null = null;
  private pending: string | null = null;
  private lastJson: string;

  constructor(
    host: HTMLElement,
    private readonly opts: BoardCanvasOptions,
  ) {
    const doc = parseDoc(opts.doc);
    this.lastJson = opts.doc ?? '';
    this.root = createRoot(host);
    this.root.render(
      createElement(Excalidraw, {
        langCode: 'zh-CN',
        theme: 'light',
        initialData: {
          elements: doc.elements ?? [],
          appState: doc.appState ?? {
            viewBackgroundColor: '#f7f4ec',
          },
          files: resolveFiles(doc.files, opts.proxyReady),
          scrollToContent: !doc.elements || doc.elements.length === 0,
        },
        UIOptions: {
          canvasActions: {
            loadScene: false,
            export: false,
            saveAsImage: false,
            saveToActiveFile: false,
            toggleTheme: false,
          },
        },
        onChange: (elements, appState, files) => {
          this.pending = serializeAsJSON(elements, appState, files, 'local');
          this.scheduleSave();
        },
        excalidrawAPI: (api) => {
          this.api = api;
          this.opts.onReady?.();
        },
      }),
    );
  }

  /** 当前场景的序列化结果；切换盘位前调用，保证不丢最后一次改动。 */
  serialize(): string {
    if (!this.api) return this.lastJson;
    const json = serializeAsJSON(
      this.api.getSceneElements(),
      this.api.getAppState(),
      this.api.getFiles(),
      'local',
    );
    this.lastJson = json;
    return json;
  }

  async insertCard(card: BoardCardItem, offset = 0): Promise<void> {
    if (!this.api || !card.image) return;
    const url = this.opts.proxyReady
      ? imageProxyUrl(card.image)
      : card.image;
    // 先让浏览器把图拉完/解码好，Excalidraw 再取同一个 URL 就是命中缓存；
    // 否则画布会先出现一块灰色占位，在慢网下可能停留十几秒。
    await warmImage(url);
    if (!this.api) return;
    insertBoardCard(this.api, card, url, offset);
    this.flushSoon();
  }

  insertNote(offset = 270): void {
    if (!this.api) return;
    // 便签默认落在卡牌右下方，避开刚插入的卡面；用户可随时拖动。
    insertBoardNote(this.api, offset);
    this.flushSoon();
  }

  focus(): void {
    this.api?.setActiveTool({ type: 'selection' });
  }

  destroy(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    this.root.unmount();
  }

  private scheduleSave(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.flush();
    }, 700);
  }

  /** updateScene 触发的 onChange 不一定在同步栈里，留一拍再序列化。 */
  private flushSoon(): void {
    window.setTimeout(() => this.flush(), 0);
  }

  private flush(): void {
    if (!this.pending || !this.api) return;
    this.lastJson = this.pending;
    this.pending = null;
    this.opts.onSave(this.lastJson);
  }
}
