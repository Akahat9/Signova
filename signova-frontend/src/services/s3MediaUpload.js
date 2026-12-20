export async function tryUploadMediaViaS3({
  fetchJson,
  file,
  kind = 'avatar',
  contentType = '',
} = {}) {
  if (typeof fetchJson !== 'function' || !file) return null;
  const resolvedType = String(contentType || file.type || '').trim().toLowerCase();
  if (!resolvedType || !Number.isFinite(file.size) || file.size <= 0) return null;

  try {
    const presign = await fetchJson('/api/media/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind,
        contentType: resolvedType,
        sizeBytes: file.size,
      }),
    });
    if (!presign?.uploadUrl || !presign?.publicUrl) return null;

    const uploadResponse = await fetch(presign.uploadUrl, {
      method: presign.method || 'PUT',
      headers: presign.headers || { 'Content-Type': resolvedType },
      body: file,
    });
    if (!uploadResponse.ok) return null;

    return {
      provider: 's3',
      publicUrl: presign.publicUrl,
      objectKey: presign.objectKey,
    };
  } catch {
    return null;
  }
}
