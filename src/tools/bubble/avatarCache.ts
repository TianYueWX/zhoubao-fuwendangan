import { loadBubbleImage } from "./render";

/**
 * 预设头像的本地缓存。
 *
 * 预设图来自 Supabase Storage，体积都很小（当前 7–20KB），适合放进
 * Cache Storage。这样刷新页面、甚至短暂离线时，画布仍能拿到头像，
 * 不用每次都走网络。上传的临时头像不经过这里，仍然只活在内存里。
 */
const CACHE_NAME = "riftbound-bubble-avatars-v1";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 80;
const FETCH_TIMEOUT_MS = 15_000;
const CACHED_AT_HEADER = "x-bubble-cached-at";

const inFlight = new Map<string, Promise<Blob | null>>();

function isRemoteAvatar(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

async function openAvatarCache(): Promise<Cache | null> {
  if (typeof window === "undefined" || !("caches" in window)) return null;
  try {
    return await window.caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

export async function readCachedAvatar(url: string): Promise<Blob | null> {
  const cache = await openAvatarCache();
  if (!cache) return null;
  try {
    const response = await cache.match(url);
    if (!response) return null;
    const cachedAt = Number(response.headers.get(CACHED_AT_HEADER) ?? 0);
    if (cachedAt > 0 && Date.now() - cachedAt > CACHE_TTL_MS) {
      await cache.delete(url);
      return null;
    }
    return await response.blob();
  } catch {
    return null;
  }
}

async function trimAvatarCache(cache: Cache): Promise<void> {
  try {
    const requests = await cache.keys();
    if (requests.length <= MAX_ENTRIES) return;
    const entries = await Promise.all(
      requests.map(async (request) => {
        const response = await cache.match(request);
        return {
          request,
          cachedAt: Number(response?.headers.get(CACHED_AT_HEADER) ?? 0),
        };
      }),
    );
    entries.sort((a, b) => a.cachedAt - b.cachedAt);
    const overflow = entries.slice(0, Math.max(0, entries.length - MAX_ENTRIES));
    await Promise.all(overflow.map(({ request }) => cache.delete(request)));
  } catch {
    /* 清理失败不影响当前这次加载 */
  }
}

async function writeCachedAvatar(url: string, blob: Blob): Promise<void> {
  const cache = await openAvatarCache();
  if (!cache) return;
  try {
    const headers = new Headers({
      "content-type": blob.type || "image/webp",
      [CACHED_AT_HEADER]: String(Date.now()),
    });
    await cache.put(url, new Response(blob, { headers }));
    void trimAvatarCache(cache);
  } catch {
    /* 配额不足或不允许写入时，静默退回网络 */
  }
}

async function fetchAvatarBlob(url: string): Promise<Blob | null> {
  const existing = inFlight.get(url);
  if (existing) return existing;

  const request = (async (): Promise<Blob | null> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        mode: "cors",
        credentials: "omit",
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const blob = await response.blob();
      if (blob.size === 0) return null;
      if (blob.type && !blob.type.startsWith("image/")) return null;
      return blob;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  })();

  inFlight.set(url, request);
  try {
    return await request;
  } finally {
    inFlight.delete(url);
  }
}

function loadBlobImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("本地缓存头像解码失败"));
    };
    image.src = objectUrl;
  });
}

async function deleteCachedAvatar(url: string): Promise<void> {
  const cache = await openAvatarCache();
  if (!cache) return;
  try {
    await cache.delete(url);
  } catch {
    /* noop */
  }
}

/**
 * 加载头像：远程预设优先走 Cache Storage，再走网络；上传的 data URL
 * 直接交给普通图片加载。任何缓存异常都不会阻断头像显示。
 */
export async function loadAvatarImage(url: string): Promise<HTMLImageElement> {
  if (!isRemoteAvatar(url)) return loadBubbleImage(url);

  const cached = await readCachedAvatar(url);
  if (cached) {
    try {
      return await loadBlobImage(cached);
    } catch {
      await deleteCachedAvatar(url);
    }
  }

  const fetched = await fetchAvatarBlob(url);
  if (fetched) {
    try {
      const image = await loadBlobImage(fetched);
      void writeCachedAvatar(url, fetched);
      return image;
    } catch {
      /* 网络 Blob 解不开时，最后再交给 <img> 试一次 */
    }
  }

  return loadBubbleImage(url);
}
