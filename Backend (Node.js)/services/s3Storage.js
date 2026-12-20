const crypto = require('crypto');
const { readJson, sendJson } = require('./aiClient');
const { verifyFirebaseRequest } = require('./firebaseAdmin');
const { enforceRateLimitDistributed, statusForError } = require('./requestSecurity');

const ALLOWED_KINDS = new Set(['avatar', 'community_video', 'community_image', 'attachment']);
const ALLOWED_MIME_EXT = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['video/mp4', 'mp4'],
  ['video/webm', 'webm'],
]);
const MAX_MEDIA_BYTES = Number(process.env.SIGNOVA_MAX_MEDIA_UPLOAD_BYTES || 25 * 1024 * 1024);

function getS3Config() {
  const bucket = String(process.env.AWS_S3_BUCKET || '').trim();
  const region = String(process.env.AWS_S3_REGION || 'ap-south-1').trim();
  const accessKeyId = String(process.env.AWS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(process.env.AWS_SECRET_ACCESS_KEY || '').trim();
  const endpoint = String(process.env.AWS_S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const publicBaseUrl = String(process.env.AWS_S3_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  return {
    configured: Boolean(bucket && accessKeyId && secretAccessKey),
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    endpoint,
    publicBaseUrl,
  };
}

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

function createPresignedPutUrl({
  objectKey,
  contentType,
  expiresInSeconds = 300,
  now = new Date(),
  config = getS3Config(),
}) {
  if (!config.configured) {
    const error = new Error('AWS S3 storage is not configured');
    error.statusCode = 503;
    throw error;
  }

  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;

  const baseHost = config.endpoint
    ? new URL(config.endpoint)
    : new URL(`https://${config.bucket}.s3.${config.region}.amazonaws.com`);
  const usePathStyle = Boolean(config.endpoint);
  const canonicalUri = usePathStyle
    ? `/${encodeRfc3986(config.bucket)}/${objectKey.split('/').map(encodeRfc3986).join('/')}`
    : `/${objectKey.split('/').map(encodeRfc3986).join('/')}`;

  const queryParams = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(Math.max(60, Math.min(900, expiresInSeconds))),
    'X-Amz-SignedHeaders': 'content-type;host',
  });
  const sortedQuery = Array.from(queryParams.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `content-type:${contentType}\nhost:${baseHost.host}\n`;
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    sortedQuery,
    canonicalHeaders,
    'content-type;host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, config.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const uploadUrl = `${baseHost.origin}${canonicalUri}?${sortedQuery}&X-Amz-Signature=${signature}`;
  const publicUrl = config.publicBaseUrl
    ? `${config.publicBaseUrl}/${objectKey}`
    : `${baseHost.origin}${canonicalUri}`;

  return {
    uploadUrl,
    publicUrl,
    objectKey,
    expiresInSeconds: Math.max(60, Math.min(900, expiresInSeconds)),
  };
}

function s3Health() {
  const config = getS3Config();
  return config.configured
    ? { configured: true, status: 'ok', region: config.region }
    : { configured: false, status: 'disabled' };
}

async function handlePresignMediaUpload(req, res) {
  try {
    const token = await verifyFirebaseRequest(req);
    await enforceRateLimitDistributed(req, token.uid, { scope: 'media-presign', maximum: 40 });
    const body = await readJson(req);
    const kind = String(body.kind || 'community_video').trim().toLowerCase();
    const contentType = String(body.contentType || '').trim().toLowerCase();
    const sizeBytes = Number(body.sizeBytes || 0);

    if (!ALLOWED_KINDS.has(kind)) {
      sendJson(res, 400, { error: 'Unsupported media kind' });
      return;
    }
    const ext = ALLOWED_MIME_EXT.get(contentType);
    if (!ext) {
      sendJson(res, 400, { error: 'Unsupported media contentType' });
      return;
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_MEDIA_BYTES) {
      sendJson(res, 400, { error: `Media size must be between 1 byte and ${MAX_MEDIA_BYTES} bytes` });
      return;
    }

    const objectKey = `media/${kind}/${token.uid}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const signed = createPresignedPutUrl({ objectKey, contentType });
    sendJson(res, 200, {
      provider: 's3',
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      ...signed,
    });
  } catch (error) {
    if (error.retryAfterSeconds) res.setHeader('Retry-After', String(error.retryAfterSeconds));
    sendJson(res, statusForError(error), { error: error.message });
  }
}

module.exports = {
  createPresignedPutUrl,
  getS3Config,
  handlePresignMediaUpload,
  s3Health,
};
