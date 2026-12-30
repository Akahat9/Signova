const { isRedisConfigured, redisGet, redisSetEx } = require('./redisClient');

const MAX_L1_ENTRIES = 64;
const l1Cache = new Map();

function readL1(key) {
  const entry = l1Cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    l1Cache.delete(key);
    return null;
  }
  return entry.payload;
}

function writeL1(key, ttlSeconds, payload) {
  const now = Date.now();
  if (l1Cache.size >= MAX_L1_ENTRIES) {
    for (const [k, v] of l1Cache) {
      if (v.expiresAt <= now) l1Cache.delete(k);
    }
    if (l1Cache.size >= MAX_L1_ENTRIES) {
      const oldestKey = l1Cache.keys().next().value;
      if (oldestKey) l1Cache.delete(oldestKey);
    }
  }
  l1Cache.set(key, { payload, expiresAt: now + Math.max(1, ttlSeconds) * 1000 });
}

async function getOrSetCacheJson(key, ttlSeconds, fetcher) {
  const l1Hit = readL1(key);
  if (l1Hit) {
    return { ...l1Hit, cache: 'l1-hit' };
  }

  if (isRedisConfigured()) {
    try {
      const cached = await redisGet(key);
      if (cached) {
        const parsed = JSON.parse(cached);
        writeL1(key, Math.min(ttlSeconds, 15), parsed);
        return { ...parsed, cache: 'redis-hit' };
      }
    } catch {
      // Cache read failures must fall through cleanly to origin.
    }
  }

  const fresh = await fetcher();
  if (fresh && fresh.statusCode >= 200 && fresh.statusCode < 300) {
    const payload = { statusCode: fresh.statusCode, data: fresh.data };
    writeL1(key, Math.min(ttlSeconds, 15), payload);
    if (isRedisConfigured()) {
      try {
        await redisSetEx(key, ttlSeconds, JSON.stringify(payload));
      } catch {
        // Ignore transient cache write errors.
      }
    }
  }
  return { ...fresh, cache: 'miss' };
}

module.exports = {
  getOrSetCacheJson,
};
