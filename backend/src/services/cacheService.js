const Redis = require('ioredis');
const config = require('../config/env');

const CATALOG_VERSION_KEY = 'sd:ns:catalog';
const DEFAULT_SINGLE_ITEM_MAX_BYTES = 2 * 1024 * 1024; // 2 MB cap per L1 item
const REDIS_COOLDOWN_MS = 10000;

class BoundedLruCache {
  constructor({ maxEntries = config.cacheMaxEntries, maxBytes = config.cacheMaxBytes } = {}) {
    this.maxEntries = Math.max(1, Number(maxEntries) || 500);
    this.maxBytes = Math.max(1024, Number(maxBytes) || 32 * 1024 * 1024);
    this.currentBytes = 0;
    this.map = new Map();
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.delete(key);
      return null;
    }
    this.map.delete(key);
    this.map.set(key, entry);
    try {
      return JSON.parse(entry.json);
    } catch {
      this.delete(key);
      return null;
    }
  }

  set(key, value, ttlSeconds = 60) {
    let json;
    try {
      json = JSON.stringify(value);
    } catch {
      return false;
    }
    if (typeof json !== 'string') return false;
    const byteLength = Buffer.byteLength(json, 'utf8');
    if (byteLength > Math.min(DEFAULT_SINGLE_ITEM_MAX_BYTES, this.maxBytes)) {
      return false;
    }

    if (this.map.has(key)) {
      this.delete(key);
    }
    while (
      this.map.size > 0 &&
      (this.map.size >= this.maxEntries || this.currentBytes + byteLength > this.maxBytes)
    ) {
      const oldestKey = this.map.keys().next().value;
      this.delete(oldestKey);
    }

    const ttlMs = Math.max(1, Number(ttlSeconds) || 60) * 1000;
    this.map.set(key, { json, byteLength, expiresAt: Date.now() + ttlMs });
    this.currentBytes += byteLength;
    return true;
  }

  delete(key) {
    const existing = this.map.get(key);
    if (!existing) return false;
    this.currentBytes = Math.max(0, this.currentBytes - existing.byteLength);
    return this.map.delete(key);
  }

  clear() {
    this.map.clear();
    this.currentBytes = 0;
  }

  stats() {
    return {
      entries: this.map.size,
      bytes: this.currentBytes,
      maxEntries: this.maxEntries,
      maxBytes: this.maxBytes,
    };
  }
}

const l1Cache = new BoundedLruCache();
const inflightRequests = new Map();

let redisClient = null;
let redisCooldownUntil = 0;
let localCatalogVersion = 1;
let lastCatalogSyncAt = 0;

function shouldEnableRedis() {
  if (!config.redisUrl) return false;
  if (config.nodeEnv === 'test' && process.env.ENABLE_REDIS_IN_TEST !== 'true') {
    return false;
  }
  return true;
}

function getRedisClient() {
  if (!shouldEnableRedis()) return null;
  if (Date.now() < redisCooldownUntil) return null;

  if (!redisClient) {
    redisClient = new Redis(config.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
      commandTimeout: 1500,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 500, 2000);
      },
    });

    redisClient.on('error', (err) => {
      redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS;
      if (process.env.NODE_ENV !== 'test') {
        console.warn(`[Redis Notice] Circuit open (${REDIS_COOLDOWN_MS}ms fallback to L1/DB): ${err.message}`);
      }
    });

    redisClient.on('ready', () => {
      redisCooldownUntil = 0;
    });

    redisClient.connect().catch(() => {
      redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS;
    });
  }

  return redisClient;
}

function getReadyRedisClient() {
  const client = getRedisClient();
  if (!client || client.status !== 'ready' || Date.now() < redisCooldownUntil) {
    return null;
  }
  return client;
}

/**
 * Deduplicates concurrent cold-cache misses for identical keys so N burst users
 * share a single backend DB fetch instead of stampeding MongoDB.
 */
async function singleflight(key, fetcher) {
  if (inflightRequests.has(key)) {
    return inflightRequests.get(key);
  }
  const promise = (async () => fetcher())().finally(() => {
    inflightRequests.delete(key);
  });
  inflightRequests.set(key, promise);
  return promise;
}

async function getCatalogVersion() {
  const now = Date.now();
  const ready = getReadyRedisClient();
  if (!ready || now - lastCatalogSyncAt < 3000) {
    return localCatalogVersion;
  }

  try {
    const raw = await ready.get(CATALOG_VERSION_KEY);
    lastCatalogSyncAt = now;
    if (raw) {
      const parsed = parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        localCatalogVersion = Math.max(localCatalogVersion, parsed);
      }
    }
  } catch {
    redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS;
  }
  return localCatalogVersion;
}

async function bumpCatalogVersion() {
  localCatalogVersion += 1;
  lastCatalogSyncAt = Date.now();
  l1Cache.clear();

  const ready = getReadyRedisClient();
  if (!ready) return localCatalogVersion;

  try {
    const nextVer = await ready.incr(CATALOG_VERSION_KEY);
    if (Number.isFinite(nextVer) && nextVer > 0) {
      localCatalogVersion = Math.max(localCatalogVersion, nextVer);
    }
  } catch {
    redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS;
  }
  return localCatalogVersion;
}

async function buildCatalogCacheKey(suffix) {
  const ver = await getCatalogVersion();
  return `sd:cat:v${ver}:${suffix}`;
}

async function cacheAside(key, ttlSeconds, fetcher) {
  const l1Hit = l1Cache.get(key);
  if (l1Hit !== null) {
    return l1Hit;
  }

  const ready = getReadyRedisClient();
  if (ready) {
    try {
      const raw = await ready.get(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        l1Cache.set(key, parsed, Math.min(ttlSeconds, 60));
        return parsed;
      }
    } catch {
      redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS;
    }
  }

  return singleflight(key, async () => {
    const secondL1Hit = l1Cache.get(key);
    if (secondL1Hit !== null) {
      return secondL1Hit;
    }

    const fresh = await fetcher();
    if (fresh !== undefined && fresh !== null) {
      l1Cache.set(key, fresh, Math.min(ttlSeconds, 60));
      const client = getReadyRedisClient();
      if (client) {
        try {
          const serialized = JSON.stringify(fresh);
          if (Buffer.byteLength(serialized, 'utf8') <= DEFAULT_SINGLE_ITEM_MAX_BYTES) {
            await client.set(key, serialized, 'EX', Math.max(5, Number(ttlSeconds) || 60));
          }
        } catch {
          redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS;
        }
      }
    }
    return fresh;
  });
}

async function getCacheHealth() {
  const client = getRedisClient();
  let redisStatus = config.redisUrl ? 'configured_unavailable' : 'disabled';
  if (client) {
    if (client.status === 'ready') {
      try {
        await client.ping();
        redisStatus = 'ready';
      } catch {
        redisStatus = 'error';
      }
    } else {
      redisStatus = client.status || 'connecting';
    }
  }

  return {
    redis: redisStatus,
    catalogVersion: localCatalogVersion,
    l1: l1Cache.stats(),
    inflightCount: inflightRequests.size,
  };
}

async function closeCacheConnections() {
  l1Cache.clear();
  inflightRequests.clear();
  if (redisClient) {
    const client = redisClient;
    redisClient = null;
    try {
      await client.quit();
    } catch {
      client.disconnect();
    }
  }
}

module.exports = {
  BoundedLruCache,
  singleflight,
  cacheAside,
  buildCatalogCacheKey,
  bumpCatalogVersion,
  getCatalogVersion,
  getReadyRedisClient,
  getCacheHealth,
  closeCacheConnections,
  clearL1Cache: () => l1Cache.clear(),
  l1Cache,
};
