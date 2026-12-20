/**
 * Minimal in-memory TTL cache (§16, §23).
 *
 * Used for short-lived caching of expensive aggregations within a single
 * instance. Phase 12 introduces Redis; hot paths that must be shared across
 * instances should migrate there. Deliberately tiny — no eviction beyond TTL,
 * so only use it for bounded keyspaces (e.g. per-user dashboard).
 */
interface Entry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache<T> {
  private store = new Map<string, Entry<T>>();

  constructor(private readonly ttlMs: number) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }
}
