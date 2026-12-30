const crypto = require('crypto');
const { callAi, readJson, sendJson } = require('../services/aiClient');
const { verifyFirebaseRequest } = require('../services/firebaseAdmin');
const { enforceRateLimitDistributed, statusForError } = require('../services/requestSecurity');

function isLoopbackRequest(req) {
  const address = String(req.socket?.remoteAddress || '');
  return address === '127.0.0.1'
    || address === '::1'
    || address === '::ffff:127.0.0.1';
}

function isLocalAppOrigin(req) {
  const origin = String(req.headers.origin || '');
  return !origin
    || origin === 'null'
    || origin === 'http://localhost:3000'
    || origin === 'http://127.0.0.1:3000';
}

async function verifyAiRequest(req) {
  try {
    return await verifyFirebaseRequest(req);
  } catch (error) {
    const localFallbackEnabled = process.env.SIGNOVA_ALLOW_LOCAL_AI_WITHOUT_AUTH !== 'false';
    if (
      process.env.NODE_ENV !== 'production'
      && localFallbackEnabled
      && isLoopbackRequest(req)
      && isLocalAppOrigin(req)
    ) {
      return { uid: 'signova-local-desktop', email_verified: true, localDevelopment: true };
    }
    throw error;
  }
}

function scopedSessionId(uid, requestedSessionId) {
  return crypto.createHash('sha256')
    .update(`${uid}:${String(requestedSessionId || 'primary').slice(0, 128)}`)
    .digest('hex');
}

async function handleTranslate(req, res, path) {
  try {
    const token = await verifyAiRequest(req);
    await enforceRateLimitDistributed(req, token.uid, {
      scope: 'ai-inference',
      maximum: Number(process.env.SIGNOVA_AI_REQUESTS_PER_MINUTE || 180),
    });
    const payload = await readJson(req);
    payload.session_id = scopedSessionId(token.uid, payload.session_id || payload.sessionId);
    payload.include_landmarks = payload.include_landmarks === true;
    const targetPath = path.replace('/api', '');
    const result = await callAi(targetPath, payload, req.signovaRequestId, req.signovaTrace);
    sendJson(res, result.statusCode, result.data);
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

async function handleSentence(req, res) {
  try {
    const token = await verifyAiRequest(req);
    await enforceRateLimitDistributed(req, token.uid, {
      scope: 'ai-sentence',
      maximum: Number(process.env.SIGNOVA_SENTENCE_REQUESTS_PER_MINUTE || 60),
    });
    const payload = await readJson(req);
    const result = await callAi('/sentence', payload, req.signovaRequestId, req.signovaTrace);
    sendJson(res, result.statusCode, result.data);
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

module.exports = {
  handleSentence,
  handleTranslate,
};
