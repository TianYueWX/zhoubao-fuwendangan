/* ================================================================
 * src/tools/board/inbox.ts
 *
 * 卡牌详情 → 白板 的收件箱。
 *
 * 详情弹窗在 carddex / collection 两个页面里，白板是另一个路由；
 * 用 localStorage 转交一张卡，等白板打开时再消费，避免两套视图
 * 直接耦合，也避免跳路由丢状态。
 * ============================================================== */

const INBOX_KEY = 'board:v1:inbox';
const MAX_ITEMS = 30;

export interface BoardCardRef {
  /** 卡牌编号，如 OGN-308 */
  cardNo: string;
  name: string;
  /** 卡图 CDN 地址（远程原图；白板插入时再决定走不走缓存代理） */
  image: string;
  at: number;
}

function read(): BoardCardRef[] {
  try {
    const raw = localStorage.getItem(INBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BoardCardRef =>
        !!item &&
        typeof item.cardNo === 'string' &&
        typeof item.name === 'string' &&
        typeof item.image === 'string',
    );
  } catch {
    return [];
  }
}

function write(items: BoardCardRef[]): void {
  try {
    localStorage.setItem(INBOX_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    /* 隐私模式：本次点击的卡就丢，不影响白板本身 */
  }
}

export function addToBoardInbox(item: Omit<BoardCardRef, 'at'>): void {
  const next: BoardCardRef = { ...item, at: Date.now() };
  write([next, ...read()]);
}

/** 取走并清空收件箱；白板打开时调用一次。 */
export function takeBoardInbox(): BoardCardRef[] {
  const items = read();
  if (items.length > 0) write([]);
  return items;
}

export function peekBoardInbox(): BoardCardRef[] {
  return read();
}
