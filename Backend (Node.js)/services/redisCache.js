const { isRedisConfigured, redisGet, redisSetEx } = require('./redisClient');

async function getOrSetCacheJson(key, ttlSeconds, fetcher) {
  if (isRedisConfigured()) {
    try {
      const cached = await redisGet(key);
      if (cached) {
        return { ...JSON.parse(cached), cache: 'hit' };
      }
    } catch {
      // Cache read failures must fall through cleanly to origin.
    }
  }

  const fresh = await fetcher();
  if (isRedisConfigured() && fresh && fresh.statusCode >= 200 && fresh.statusCode < 300) {
    try {
      await redisSetEx(key, ttlSeconds, JSON.stringify({
        statusCode: fresh.statusCode,
        data: fresh.data,
      }));
    } catch {
      // Ignore transient cache write errors.
    }
  }
  return { ...fresh, cache: 'miss' };
}

module.exports = {
  getOrSetCacheJson,
};
