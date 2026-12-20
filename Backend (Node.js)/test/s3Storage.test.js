const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createPresignedPutUrl } = require('../services/s3Storage');

test('createPresignedPutUrl generates a valid AWS SigV4 URL', () => {
  const result = createPresignedPutUrl({
    objectKey: 'media/avatar/user-1/test.png',
    contentType: 'image/png',
    expiresInSeconds: 300,
    now: new Date('2026-12-20T00:00:00.000Z'),
    config: {
      configured: true,
      bucket: 'signova-media',
      region: 'ap-south-1',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret-example-key',
      endpoint: '',
      publicBaseUrl: '',
    },
  });

  const parsed = new URL(result.uploadUrl);
  assert.equal(parsed.origin, 'https://signova-media.s3.ap-south-1.amazonaws.com');
  assert.equal(parsed.pathname, '/media/avatar/user-1/test.png');
  assert.equal(parsed.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.equal(parsed.searchParams.get('X-Amz-SignedHeaders'), 'content-type;host');
  assert.match(parsed.searchParams.get('X-Amz-Signature') || '', /^[0-9a-f]{64}$/);
  assert.equal(result.publicUrl, 'https://signova-media.s3.ap-south-1.amazonaws.com/media/avatar/user-1/test.png');
});

test('createPresignedPutUrl supports custom S3-compatible endpoint and CDN URL', () => {
  const result = createPresignedPutUrl({
    objectKey: 'media/community_video/user-1/clip.mp4',
    contentType: 'video/mp4',
    config: {
      configured: true,
      bucket: 'signova-r2',
      region: 'auto',
      accessKeyId: 'R2KEY',
      secretAccessKey: 'R2SECRET',
      endpoint: 'https://account.r2.cloudflarestorage.com',
      publicBaseUrl: 'https://cdn.signova.app',
    },
  });

  const parsed = new URL(result.uploadUrl);
  assert.equal(parsed.pathname, '/signova-r2/media/community_video/user-1/clip.mp4');
  assert.equal(result.publicUrl, 'https://cdn.signova.app/media/community_video/user-1/clip.mp4');
});
