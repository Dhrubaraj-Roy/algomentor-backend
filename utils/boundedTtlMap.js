/**
 * Bounded in-memory Map with per-entry TTL expiration and oldest-key eviction.
 * Shared by in-memory fallback stores in rateLimiter and budgetTracker.
 */
class BoundedTtlMap {
  constructor(maxEntries = 10000, nowFn = () => Date.now()) {
    this.maxEntries = maxEntries;
    this.nowFn = nowFn;
    this.store = new Map();
  }

  _prune(now) {
    if (this.store.size < this.maxEntries) return;
    for (const [k, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(k);
      }
    }
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (!oldestKey) break;
      this.store.delete(oldestKey);
    }
  }

  get(key) {
    const now = this.nowFn();
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return undefined;
    }
    return entry;
  }

  getOrCreate(key, ttlMs, initValueFn) {
    const existing = this.get(key);
    if (existing) return existing;

    const now = this.nowFn();
    this._prune(now);
    const created = {
      ...initValueFn(),
      expiresAt: now + ttlMs,
    };
    this.store.set(key, created);
    return created;
  }

  delete(key) {
    return this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }
}

module.exports = BoundedTtlMap;
