/* ================================================================
 * src/tools/board/pool.ts
 *
 * 白板 —— 卡池接入。
 *
 * 与结算链的 pool 不同：白板是自由笔记，不做「平卡」筛选，
 * 全量卡牌（含传奇、战场、符文与禁卡）都可以贴到画板上。
 * 卡图仍走 CardCatalog 的 SC 优先裁决，和站点其他地方一致。
 * ============================================================== */

import type { CardCatalog, RawCardPrintRow } from '@/types';

export interface BoardCardItem {
  /** 卡牌编号，如 OGN-308 */
  id: string;
  name: string;
  subtitle: string;
  energy: number;
  rarity: string;
  category: string;
  colors: readonly string[];
  region: string;
  power: number;
  championTag: string;
  /** 卡图 CDN 地址；可能为空（卡表缺图） */
  image: string;
  /** 列表缩略图：优先用同编号 EN 印本的 Sanity 缩放图，几十 KB 就能出图 */
  thumbImage: string;
}

/** 只对 Sanity（cmsassets）的图做服务端缩放；其他 CDN 原图返回。 */
function sizedThumb(url: string, width = 240): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'cmsassets.rgpub.io') return url;
    parsed.searchParams.set('w', String(width));
    parsed.searchParams.set('fm', 'webp');
    parsed.searchParams.set('q', '80');
    return parsed.toString();
  } catch {
    return url;
  }
}

export function buildBoardPool(
  catalog: CardCatalog,
  prints: readonly RawCardPrintRow[] = [],
): BoardCardItem[] {
  // 缩略图走 EN 印本：SC 印本只在 playloltcg 上提供原图，没有缩放参数，
  // 42 张 350KB 的缩略图会把慢网拖死；EN 图来自 Sanity，w=240 后约 15KB。
  // 画布里插入的仍是 SC 正图，缩略图只负责「一眼认出是哪张」。
  const thumbByNo = new Map<string, string>();
  for (const print of prints) {
    if (String(print.language ?? '').trim().toUpperCase() !== 'EN') continue;
    const no = String(print.card_no_extend ?? '').replace(/\*$/, '').trim();
    const img = typeof print.img_cdn === 'string' ? print.img_cdn : '';
    if (!no || !img.startsWith('http') || thumbByNo.has(no)) continue;
    thumbByNo.set(no, sizedThumb(img));
  }

  const items: BoardCardItem[] = [];
  for (const [id, meta] of catalog.byId) {
    items.push({
      id,
      name: meta.name,
      subtitle: meta.subtitle,
      energy: meta.energy,
      rarity: meta.rarity,
      category: meta.category,
      colors: meta.colors,
      region: meta.region,
      power: meta.power,
      championTag: meta.championTag,
      image: catalog.cardImg.get(id) ?? '',
      thumbImage: thumbByNo.get(id) ?? '',
    });
  }
  return items;
}

/** 空格分词，全部命中才算匹配；支持中文、编号与英文名。 */
export function searchBoardPool(
  pool: readonly BoardCardItem[],
  keyword: string,
): BoardCardItem[] {
  const tokens = keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [...pool];

  return pool.filter((item) => {
    const haystack = [
      item.id,
      item.name,
      item.subtitle,
      item.region,
      item.championTag,
      item.rarity,
      item.category,
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}
