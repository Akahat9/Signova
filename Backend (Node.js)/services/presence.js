const { readJson, sendJson } = require('./aiClient');
const { verifyFirebaseRequest } = require('./firebaseAdmin');
const { isRedisConfigured, redisGet, redisSetEx } = require('./redisClient');
const { publishPresenceEvent } = require('./realtimeWs');
const { enforceRateLimitDistributed, statusForError } = require('./requestSecurity');

const PRESENCE_TTL_SECONDS = Number(process.env.SIGNOVA_PRESENCE_TTL_SECONDS || 60);
const MAX_LOCAL_PRESENCE = Number(process.env.SIGNOVA_PRESENCE_MAX_ENTRIES || 10_000);
const localPresence = new Map();
const ALLOWED_STATES = new Set(['online', 'away', 'typing', 'in_call', 'idle', 'offline', 'hidden']);

function setBoundedLocalPresence(uid, entry) {
  const now = Date.now();
  if (localPresence.size >= MAX_LOCAL_PRESENCE) {
    for (const [k, v] of localPresence) {
      if (!v || v.expiresAt <= now) localPresence.delete(k);
    }
    if (localPresence.size >= MAX_LOCAL_PRESENCE) {
      const oldestKey = localPresence.keys().next().value;
      if (oldestKey) localPresence.delete(oldestKey);
    }
  }
  localPresence.set(uid, entry);
}

function normalizeUid(value) {
  const uid = String(value || '').trim();
  return /^[a-zA-Z0-9._:-]{1,128}$/.test(uid) ? uid : '';
}

async function handleSetPresence(req, res) {
  try {
    const token = await verifyFirebaseRequest(req);
    await enforceRateLimitDistributed(req, token.uid, {
      scope: 'presence-write',
      maximum: 120,
    });
    const body = await readJson(req);
    const status = ALLOWED_STATES.has(String(body.status || '').toLowerCase())
      ? String(body.status).toLowerCase()
      : 'online';
    const record = {
      uid: token.uid,
      status,
      typingTo: normalizeUid(body.typingTo || ''),
      inCallWith: normalizeUid(body.inCallWith || ''),
      updatedAt: Date.now(),
    };
    const serialized = JSON.stringify(record);
    if (isRedisConfigured()) {
      await redisSetEx(`presence:${token.uid}`, PRESENCE_TTL_SECONDS, serialized);
    }
    setBoundedLocalPresence(token.uid, { ...record, expiresAt: Date.now() + PRESENCE_TTL_SECONDS * 1000 });
    void publishPresenceEvent(record).catch(() => undefined);
    sendJson(res, 200, { ok: true, presence: record, store: isRedisConfigured() ? 'redis' : 'memory' });
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

async function handleGetPresence(req, res, url) {
  try {
    const token = await verifyFirebaseRequest(req);
    await enforceRateLimitDistributed(req, token.uid, {
      scope: 'presence-read',
      maximum: 180,
    });
    const targetUid = normalizeUid(url.searchParams.get('uid') || token.uid);
    if (!targetUid) {
      sendJson(res, 400, { error: 'Invalid uid parameter' });
      return;
    }

    let presence = null;
    if (isRedisConfigured()) {
      const raw = await redisGet(`presence:${targetUid}`);
      if (raw) {
        try {
          presence = JSON.parse(raw);
        } catch {
          presence = null;
        }
      }
    }
    if (!presence) {
      const local = localPresence.get(targetUid);
      if (local && local.expiresAt > Date.now()) {
        presence = {
          uid: local.uid,
          status: local.status,
          typingTo: local.typingTo,
          inCallWith: local.inCallWith,
          updatedAt: local.updatedAt,
        };
      }
    }
    sendJson(res, 200, {
      uid: targetUid,
      presence: presence || { uid: targetUid, status: 'offline', typingTo: '', inCallWith: '', updatedAt: null },
    });
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

module.exports = {
  handleGetPresence,
  handleSetPresence,
};
