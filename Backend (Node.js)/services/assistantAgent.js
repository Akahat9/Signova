const { readJson, sendJson, signs } = require('./aiClient');
const { verifyFirebaseRequest } = require('./firebaseAdmin');
const { isPostgresConfigured, query: pgQuery } = require('./postgresClient');
const { getOrSetCacheJson } = require('./redisCache');
const { isRedisConfigured, redisIncrWindow } = require('./redisClient');
const { enforceRateLimitDistributed, statusForError } = require('./requestSecurity');

const FREE_DAILY_LIMIT = Number(process.env.SIGNOVA_AI_CHAT_FREE_DAILY || 30);
const PRO_DAILY_LIMIT = Number(process.env.SIGNOVA_AI_CHAT_PRO_DAILY || 500);
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'do', 'does', 'did', 'in', 'on', 'at', 'for', 'and', 'or', 'that',
  'this', 'with', 'please', 'pls', 'can', 'could', 'would', 'should', 'will',
]);
const QUESTION_WORDS = new Set(['what', 'where', 'when', 'who', 'why', 'how', 'which', 'kya', 'kahan', 'kab', 'kaun', 'kyun', 'kaise']);
const NEGATION_WORDS = new Set(['not', 'no', 'never', 'dont', "don't", 'nahi', 'nahin', 'mat']);

function cleanText(value, max = 600) {
  return String(value || '').trim().slice(0, max);
}

function toIslGloss(sentence) {
  const cleaned = cleanText(sentence, 240)
    .toLowerCase()
    .replace(/[^a-z0-9\s?']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const tokens = cleaned.split(' ').filter((word) => word && !STOP_WORDS.has(word));
  const core = [];
  const trailing = [];
  for (const token of tokens) {
    if (QUESTION_WORDS.has(token) || NEGATION_WORDS.has(token)) {
      trailing.push(token.toUpperCase());
    } else {
      core.push(token.toUpperCase());
    }
  }
  const gloss = [...core, ...trailing].slice(0, 14).join(' ');
  return gloss || cleaned.toUpperCase();
}

async function resolveAuthoritativeTier(uid) {
  if (!isPostgresConfigured()) return 'free';
  try {
    const result = await pgQuery(
      'SELECT subscription_tier AS "subscriptionTier" FROM user_profiles WHERE uid = $1',
      [uid],
    );
    const tier = String(result.rows[0]?.subscriptionTier || 'free').toLowerCase();
    return tier.includes('pro') || tier.includes('student') ? 'pro' : 'free';
  } catch {
    return 'free';
  }
}

async function consumeDailyQuota(uid, tier) {
  const limit = tier === 'pro' ? PRO_DAILY_LIMIT : FREE_DAILY_LIMIT;
  if (!isRedisConfigured()) {
    return { used: 1, limit, tier, allowed: true };
  }
  const day = new Date().toISOString().slice(0, 10);
  const key = `assistant:quota:${uid}:${day}`;
  const used = await redisIncrWindow(key, 86_400).catch(() => 1);
  return {
    used: Number(used || 1),
    limit,
    tier,
    allowed: Number(used || 1) <= limit,
  };
}

function normalizeCatalog(raw) {
  if (Array.isArray(raw?.signs)) return raw.signs;
  if (Array.isArray(raw)) return raw;
  return [];
}

function searchCatalog(catalog, queryText, preferredDialect) {
  const tokens = cleanText(queryText, 200)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['sign', 'signs', 'teach', 'show', 'how', 'tell', 'what', 'mean', 'isl', 'asl', 'in', 'for', 'the', 'me'].includes(w));
  if (!tokens.length || !catalog.length) return [];

  const scored = [];
  for (const item of catalog) {
    const label = String(item?.label || '').toLowerCase();
    const title = String(item?.sign || item?.title || '').toLowerCase();
    const lang = String(item?.language || '').toUpperCase();
    let score = 0;
    for (const token of tokens) {
      if (label === token || title === token) score += 10;
      else if (title.includes(token) || label.includes(token)) score += 4;
    }
    if (score > 0 && preferredDialect && lang === preferredDialect) score += 2;
    if (score > 0) scored.push({ item, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ item }) => ({
      label: item.label || '',
      sign: item.sign || item.title || item.label || '',
      language: item.language || preferredDialect || 'ISL',
      hint: item.hint || 'Hold steady inside the camera frame.',
    }));
}

function buildQuizPrompt(catalog, dialect) {
  const filtered = catalog.filter((item) => !dialect || String(item?.language || '').toUpperCase() === dialect);
  const pool = filtered.length >= 4 ? filtered : catalog;
  if (!pool.length) {
    return {
      reply: `Quick ${dialect} Quiz: In ${dialect}, where do question words (like WHAT / WHERE / HOW) usually go in a sentence?\nA) Start of the sentence\nB) End of the sentence\nC) Ignored completely\n\nReply A, B, or C!`,
      toolUsed: 'generate_practice_quiz',
    };
  }
  const pick = pool[Math.floor(Date.now() / 60_000) % pool.length];
  const label = String(pick?.sign || pick?.label || 'Hello');
  return {
    reply: `Quick ${dialect} Practice Challenge:\nTry signing **"${label}"** in the camera (Translate tab) and keep your hands clearly visible at chest level.\nTip: ${pick?.hint || 'Keep smooth, steady movement and matching facial expression.'}`,
    toolUsed: 'generate_practice_quiz',
  };
}

async function runAgent(message, { preferredSignLanguage = 'ISL', skillLevel = 'Beginner' } = {}) {
  const clean = cleanText(message, 600);
  const lower = clean.toLowerCase();
  const dialect = ['ISL', 'ASL'].includes(String(preferredSignLanguage || '').toUpperCase())
    ? String(preferredSignLanguage).toUpperCase()
    : 'ISL';

  const cachedCatalog = await getOrSetCacheJson('cache:signs:v1', 300, signs).catch(() => ({ data: { signs: [] } }));
  const catalog = normalizeCatalog(cachedCatalog?.data);

  // Tool 1: Text-to-ISL/ASL Gloss conversion
  if (lower.includes('gloss') || lower.includes('convert') || lower.includes('translate:')) {
    const targetPhrase = clean
      .replace(/^(convert|translate|to isl gloss|isl gloss|gloss)\s*:?\s*/i, '')
      .replace(/\s+(to|into)\s+(isl|asl)\s*(gloss)?\s*$/i, '')
      .trim() || clean;
    const gloss = toIslGloss(targetPhrase);
    return {
      reply: `${dialect} Gloss for "${targetPhrase}":\n**${gloss}**\n\nSigning tip: Keep eyebrows raised for yes/no questions and lowered for WH-questions (WHAT/WHERE/HOW).`,
      toolUsed: 'text_to_isl_gloss',
      gloss,
      matchedSigns: [],
      suggestions: ['Give me a quick quiz', 'Teach me Hello in ISL', 'How do video calls work?'],
    };
  }

  // Tool 2: Quick interactive practice quiz
  if (lower.includes('quiz') || lower.includes('practice') || lower.includes('challenge')) {
    const quiz = buildQuizPrompt(catalog, dialect);
    return {
      ...quiz,
      gloss: '',
      matchedSigns: [],
      suggestions: ['Convert "Where are you going?" to ISL Gloss', 'Teach me Thank you', 'Tips for better accuracy'],
    };
  }

  // Tool 3: Search Signova live sign dictionary (RAG)
  const matchedSigns = searchCatalog(catalog, clean, dialect);
  if (matchedSigns.length > 0) {
    const lines = matchedSigns.map((s, idx) => `${idx + 1}. **${s.sign}** (${s.language}) — ${s.hint}`);
    return {
      reply: `Found ${matchedSigns.length} matching sign${matchedSigns.length === 1 ? '' : 's'} in Signova Library:\n${lines.join('\n')}\n\nOpen the **Library** tab to study demo clips, or **Translate** to practice live.`,
      toolUsed: 'search_sign_library',
      gloss: toIslGloss(matchedSigns[0].sign),
      matchedSigns,
      suggestions: ['Give me a quick quiz', 'Convert a sentence to ISL Gloss', 'Tips for better accuracy'],
    };
  }

  // Tool 4: App & feature guidance
  if (lower.includes('call') || lower.includes('meeting') || lower.includes('drop')) {
    return {
      reply: 'Video & Voice Sign Calls run over encrypted WebRTC (DTLS-SRTP) with live caption sync. For the smoothest call: keep good front lighting, enable Translate, and hard-refresh if you just updated.',
      toolUsed: 'app_help',
      gloss: '',
      matchedSigns: [],
      suggestions: ['Tips for better accuracy', 'Give me a quick quiz', 'What is Signova Pro?'],
    };
  }
  if (lower.includes('accuracy') || lower.includes('fast') || lower.includes('slow') || lower.includes('lag')) {
    return {
      reply: `For higher accuracy & speed (${dialect}, ${skillLevel} level):\n1. Keep both hands & upper shoulders clearly inside frame.\n2. Use **Settings → AI Engine → Low Latency** on older laptops.\n3. Hold each sign steady for ~1 second.`,
      toolUsed: 'app_help',
      gloss: '',
      matchedSigns: [],
      suggestions: ['Give me a quick quiz', 'Convert "How are you?" to ISL Gloss', 'What is Signova Pro?'],
    };
  }
  if (lower.includes('pro') || lower.includes('paid') || lower.includes('plan')) {
    return {
      reply: '**Signova Free** includes live sign translation, dictionary Q&A, ISL gloss conversion, and daily practice quizzes.\n**Signova Pro (coming soon with verified billing)** unlocks unlimited AI coaching, automatic call transcript summaries, and custom sign script builders.',
      toolUsed: 'app_help',
      gloss: '',
      matchedSigns: [],
      suggestions: ['Give me a quick quiz', 'Convert "Good morning" to ISL Gloss'],
    };
  }

  return {
    reply: `I am **Signova AI** (${dialect} · ${skillLevel} mode). I currently know **${catalog.length} live signs** and can:\n• Search signs from the Library\n• Convert English/Hinglish sentences to **${dialect} Gloss**\n• Generate practice quizzes\n• Help with calls, privacy, and translation speed`,
    toolUsed: 'assistant_overview',
    gloss: '',
    matchedSigns: [],
    suggestions: ['Convert "Where are you going?" to ISL Gloss', 'Give me a quick quiz', 'Tips for better accuracy'],
  };
}

async function handleAssistantChat(req, res) {
  try {
    const token = await verifyFirebaseRequest(req);
    await enforceRateLimitDistributed(req, token.uid, { scope: 'assistant-chat', maximum: 30 });
    const body = await readJson(req);
    const message = cleanText(body.message, 600);
    if (!message) {
      sendJson(res, 400, { error: 'message is required' });
      return;
    }

    const tier = await resolveAuthoritativeTier(token.uid);
    const quota = await consumeDailyQuota(token.uid, tier);
    if (!quota.allowed) {
      sendJson(res, 429, {
        error: `Daily ${tier} AI assistant limit reached (${quota.limit}/day). Upgrade to Signova Pro for higher limits.`,
        quota: { used: quota.used, limit: quota.limit, tier: quota.tier },
      });
      return;
    }

    const result = await runAgent(message, {
      preferredSignLanguage: body.preferredSignLanguage,
      skillLevel: body.skillLevel,
    });
    sendJson(res, 200, {
      ...result,
      quota: { used: quota.used, limit: quota.limit, tier: quota.tier },
      provider: 'signova-agent-local',
    });
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

module.exports = {
  handleAssistantChat,
  runAgent,
  toIslGloss,
};
