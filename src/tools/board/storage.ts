/* ================================================================
 * src/tools/board/storage.ts
 *
 * 白板 —— 本机多盘位持久化。
 *
 * 只存两种 key：
 *   board:v1:index            盘位索引（当前盘位 + 每个盘位的标题/更新时间）
 *   board:v1:doc:<boardId>    Excalidraw 序列化 JSON 字符串
 *
 * 为什么把整份 JSON 当字符串存：
 *   Excalidraw 自己就有 serializeAsJSON / restore，字符串是它的稳定交换格式；
 *   白板视图不需要理解元素结构，切盘位时整体替换即可。
 * ============================================================== */

const INDEX_KEY = 'board:v1:index';
const DOC_PREFIX = 'board:v1:doc:';
const MAX_TITLE = 40;

export interface BoardSummary {
  id: string;
  title: string;
  updatedAt: number;
}

export interface BoardIndex {
  activeId: string;
  boards: BoardSummary[];
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    return `b_${crypto.randomUUID()}`;
  return `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 隐私模式或配额满：白板仍可继续用，只是不落盘 */
  }
}

function isSummary(value: unknown): value is BoardSummary {
  if (!value || typeof value !== 'object') return false;
  const v = value as BoardSummary;
  return (
    typeof v.id === 'string' &&
    typeof v.title === 'string' &&
    typeof v.updatedAt === 'number'
  );
}

export function newBoardSummary(title: string): BoardSummary {
  return {
    id: makeId(),
    title: title.slice(0, MAX_TITLE) || '未命名白板',
    updatedAt: Date.now(),
  };
}

/** 读取盘位索引；首次访问自动建一块白板。 */
export function loadBoardIndex(): BoardIndex {
  const saved = readJson<BoardIndex>(INDEX_KEY);
  if (saved && Array.isArray(saved.boards)) {
    const boards = saved.boards.filter(isSummary);
    if (boards.length > 0) {
      const activeId = boards.some((b) => b.id === saved.activeId)
        ? saved.activeId
        : boards[0]!.id;
      const index = { activeId, boards };
      if (activeId !== saved.activeId || boards.length !== saved.boards.length)
        saveBoardIndex(index);
      return index;
    }
  }

  const board = newBoardSummary('我的第一块白板');
  const index = { activeId: board.id, boards: [board] };
  saveBoardIndex(index);
  return index;
}

export function saveBoardIndex(index: BoardIndex): void {
  writeJson(INDEX_KEY, index);
}

export function boardDocKey(id: string): string {
  return `${DOC_PREFIX}${id}`;
}

export function readBoardDoc(id: string): string | null {
  try {
    return localStorage.getItem(boardDocKey(id));
  } catch {
    return null;
  }
}

export function writeBoardDoc(id: string, json: string): number {
  const updatedAt = Date.now();
  try {
    localStorage.setItem(boardDocKey(id), json);
  } catch {
    /* 配额满：返回时间戳，视图仍显示「已保存」会误导；由调用方兜底 */
  }
  return updatedAt;
}

export function removeBoardDoc(id: string): void {
  try {
    localStorage.removeItem(boardDocKey(id));
  } catch {
    /* ignore */
  }
}

/** 在索引里新建一块盘位，返回新盘位与更新后的索引。 */
export function createBoardInIndex(
  index: BoardIndex,
  title?: string,
): { index: BoardIndex; board: BoardSummary } {
  const name = (title ?? nextDefaultTitle(index)).slice(0, MAX_TITLE);
  const board = newBoardSummary(name);
  const next: BoardIndex = {
    activeId: board.id,
    boards: [board, ...index.boards],
  };
  saveBoardIndex(next);
  return { index: next, board };
}

export function nextDefaultTitle(index: BoardIndex): string {
  let n = index.boards.length + 1;
  const used = new Set(index.boards.map((b) => b.title));
  while (used.has(`白板 ${n}`)) n += 1;
  return `白板 ${n}`;
}

export function touchBoard(
  index: BoardIndex,
  id: string,
  updatedAt: number,
): BoardIndex {
  const next: BoardIndex = {
    ...index,
    boards: index.boards.map((b) => (b.id === id ? { ...b, updatedAt } : b)),
  };
  saveBoardIndex(next);
  return next;
}

export function renameBoard(
  index: BoardIndex,
  id: string,
  title: string,
): BoardIndex {
  const clean = title.trim().slice(0, MAX_TITLE);
  if (!clean) return index;
  const next: BoardIndex = {
    ...index,
    boards: index.boards.map((b) => (b.id === id ? { ...b, title: clean } : b)),
  };
  saveBoardIndex(next);
  return next;
}
