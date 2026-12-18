// Tiny in-memory TTL cache (no external dependency).
// For multi-server deployments swap this for Redis.

class TTLCache {
  constructor(maxEntries = 500) {
    this.store = new Map();
    this.maxEntries = maxEntries;
  }

  get(key) {
    const hit = this.store.get(key);

    if (!hit) return undefined;

    if (hit.expires < Date.now()) {
      this.store.delete(key);
      return undefined;
    }

    return hit.value;
  }

  set(key, value, ttlMs) {
    if (this.store.size >= this.maxEntries) {
      // drop the oldest entry
      const firstKey = this.store.keys().next().value;
      this.store.delete(firstKey);
    }

    this.store.set(key, { value, expires: Date.now() + ttlMs });
  }

  delete(key) {
    this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }
}

module.exports = TTLCache;
