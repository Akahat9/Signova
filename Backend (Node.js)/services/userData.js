const crypto = require('crypto');
const { readJson, sendJson } = require('./aiClient');
const { verifyFirebaseRequest } = require('./firebaseAdmin');
const { isPostgresConfigured, query: pgQuery } = require('./postgresClient');
const { enforceRateLimitDistributed, statusForError } = require('./requestSecurity');

function cleanText(value, maximum = 200) {
  return String(value || '').trim().slice(0, maximum);
}

async function handleGetProfile(req, res) {
  try {
    const token = await verifyFirebaseRequest(req);
    await enforceRateLimitDistributed(req, token.uid, { scope: 'profile-read', maximum: 120 });
    if (!isPostgresConfigured()) {
      sendJson(res, 503, { error: 'PostgreSQL is not configured' });
      return;
    }
    const result = await pgQuery(
      `SELECT uid, name, username, email, phone, show_number AS "showNumber",
              privacy_settings AS "privacySettings", subscription_tier AS "subscriptionTier",
              learning_progress AS "learningProgress", updated_at AS "updatedAt"
       FROM user_profiles
       WHERE uid = $1`,
      [token.uid],
    );
    sendJson(res, 200, { profile: result.rows[0] || null });
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

async function handleUpsertProfile(req, res) {
  try {
    const token = await verifyFirebaseRequest(req);
    await enforceRateLimitDistributed(req, token.uid, { scope: 'profile-write', maximum: 60 });
    if (!isPostgresConfigured()) {
      sendJson(res, 503, { error: 'PostgreSQL is not configured' });
      return;
    }
    const body = await readJson(req);
    const name = cleanText(body.name, 120);
    const username = cleanText(body.username, 80).toLowerCase();
    const email = cleanText(body.email || token.email, 160);
    const phone = cleanText(body.phone, 40);
    const showNumber = Boolean(body.showNumber);
    const privacySettings = body.privacySettings && typeof body.privacySettings === 'object' ? body.privacySettings : {};
    const learningProgress = body.learningProgress && typeof body.learningProgress === 'object' ? body.learningProgress : {};

    // subscription_tier is authoritative billing state — never accept it from client payloads.
    const result = await pgQuery(
      `INSERT INTO user_profiles (
         uid, name, username, email, phone, show_number,
         privacy_settings, learning_progress, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, NOW())
       ON CONFLICT (uid) DO UPDATE SET
         name = COALESCE(NULLIF(EXCLUDED.name, ''), user_profiles.name),
         username = COALESCE(NULLIF(EXCLUDED.username, ''), user_profiles.username),
         email = COALESCE(NULLIF(EXCLUDED.email, ''), user_profiles.email),
         phone = COALESCE(NULLIF(EXCLUDED.phone, ''), user_profiles.phone),
         show_number = EXCLUDED.show_number,
         privacy_settings = user_profiles.privacy_settings || EXCLUDED.privacy_settings,
         learning_progress = user_profiles.learning_progress || EXCLUDED.learning_progress,
         updated_at = NOW()
       RETURNING uid, name, username, email, phone, show_number AS "showNumber",
                 privacy_settings AS "privacySettings", subscription_tier AS "subscriptionTier",
                 learning_progress AS "learningProgress", updated_at AS "updatedAt"`,
      [
        token.uid,
        name,
        username,
        email,
        phone,
        showNumber,
        JSON.stringify(privacySettings),
        JSON.stringify(learningProgress),
      ],
    );
    sendJson(res, 200, { saved: true, profile: result.rows[0] });
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

async function handleListContacts(req, res) {
  try {
    const token = await verifyFirebaseRequest(req);
    await enforceRateLimitDistributed(req, token.uid, { scope: 'contacts-read', maximum: 120 });
    if (!isPostgresConfigured()) {
      sendJson(res, 503, { error: 'PostgreSQL is not configured', contacts: [] });
      return;
    }
    const result = await pgQuery(
      `SELECT id, contact_uid AS "firebaseUid", name, username, phone AS number,
              show_number AS "showNumber", metadata, updated_at AS "updatedAt"
       FROM contacts
       WHERE owner_uid = $1
       ORDER BY updated_at DESC`,
      [token.uid],
    );
    sendJson(res, 200, { contacts: result.rows });
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message, contacts: [] });
  }
}

async function handleUpsertContact(req, res) {
  try {
    const token = await verifyFirebaseRequest(req);
    await enforceRateLimitDistributed(req, token.uid, { scope: 'contacts-write', maximum: 60 });
    if (!isPostgresConfigured()) {
      sendJson(res, 503, { error: 'PostgreSQL is not configured' });
      return;
    }
    const body = await readJson(req);
    const name = cleanText(body.name, 120);
    if (!name) {
      sendJson(res, 400, { error: 'Contact name is required' });
      return;
    }
    const id = cleanText(body.id, 128) || crypto.randomUUID();
    const contactUid = cleanText(body.firebaseUid || body.contactUid, 128);
    const username = cleanText(body.username, 80).toLowerCase();
    const phone = cleanText(body.number || body.phone, 40);
    const showNumber = Boolean(body.showNumber);
    const metadata = body.metadata && typeof body.metadata === 'object' ? body.metadata : {};

    const result = await pgQuery(
      `INSERT INTO contacts (id, owner_uid, contact_uid, name, username, phone, show_number, metadata, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         contact_uid = EXCLUDED.contact_uid,
         name = EXCLUDED.name,
         username = EXCLUDED.username,
         phone = EXCLUDED.phone,
         show_number = EXCLUDED.show_number,
         metadata = contacts.metadata || EXCLUDED.metadata,
         updated_at = NOW()
       WHERE contacts.owner_uid = EXCLUDED.owner_uid
       RETURNING id, contact_uid AS "firebaseUid", name, username, phone AS number,
                 show_number AS "showNumber", metadata, updated_at AS "updatedAt"`,
      [id, token.uid, contactUid, name, username, phone, showNumber, JSON.stringify(metadata)],
    );
    if (!result.rowCount) {
      sendJson(res, 403, { error: 'Forbidden: contact belongs to another account' });
      return;
    }
    sendJson(res, 200, { saved: true, contact: result.rows[0] });
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

module.exports = {
  handleGetProfile,
  handleListContacts,
  handleUpsertContact,
  handleUpsertProfile,
};
