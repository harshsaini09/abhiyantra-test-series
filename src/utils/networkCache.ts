/**
 * Lightweight request deduplication, short-TTL in-memory cache, localStorage SWR helpers,
 * and mobile Data-Saver / slow-network detection.
 */

interface MemoryEntry<T> {
  data: T;
  ts: number;
}

const memoryCache = new Map<string, MemoryEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function isLowBandwidthOrSaveData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
  if (!conn) return false;
  if (conn.saveData) return true;
  const type = String(conn.effectiveType || '').toLowerCase();
  return type === 'slow-2g' || type === '2g';
}

export async function dedupedMemoryFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs = 30_000
): Promise<T> {
  const cached = memoryCache.get(key) as MemoryEntry<T> | undefined;
  if (cached && Date.now() - cached.ts < ttlMs) {
    return cached.data;
  }

  const pending = inflightRequests.get(key) as Promise<T> | undefined;
  if (pending) {
    return pending;
  }

  const req = fetcher()
    .then((result) => {
      memoryCache.set(key, { data: result, ts: Date.now() });
      inflightRequests.delete(key);
      return result;
    })
    .catch((err) => {
      inflightRequests.delete(key);
      throw err;
    });

  inflightRequests.set(key, req);
  return req;
}

export function invalidateMemoryCachePrefix(prefix: string): void {
  for (const k of Array.from(memoryCache.keys())) {
    if (k.startsWith(prefix)) {
      memoryCache.delete(k);
    }
  }
}

export function clearAllMemoryCache(): void {
  memoryCache.clear();
  inflightRequests.clear();
}

export function readLocalSwrCache<T>(storageKey: string): T | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return (parsed?.data ?? null) as T | null;
  } catch {
    return null;
  }
}

export function writeLocalSwrCache<T>(storageKey: string, data: T): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ data, ts: Date.now() }));
  } catch {
    // Ignore storage quota restrictions
  }
}

export function removeLocalSwrPrefix(prefix: string): void {
  try {
    const toDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) toDelete.push(k);
    }
    toDelete.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}
