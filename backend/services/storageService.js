const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const env = require('../config/env');

const MAX_IMAGE_BYTES = 450 * 1024;
let cachedClient = null;
let bucketReadyPromise = null;

function isStorageConfigured() {
  return Boolean(env.supabase.url && env.supabase.secretKey);
}

function getSupabaseAdmin() {
  if (!isStorageConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(env.supabase.url, env.supabase.secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedClient;
}

async function ensureBucketExists() {
  const client = getSupabaseAdmin();
  if (!client) return false;

  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const bucketName = env.supabase.bucket;
      const { data: buckets, error: listErr } = await client.storage.listBuckets();
      if (listErr) {
        throw new Error(`Supabase storage check failed: ${listErr.message}`);
      }
      const exists = Array.isArray(buckets) && buckets.some((b) => b.name === bucketName);
      if (!exists) {
        const { error: createErr } = await client.storage.createBucket(bucketName, {
          public: false,
          fileSizeLimit: 1048576,
          allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        });
        if (createErr && !/already exists/i.test(createErr.message || '')) {
          throw new Error(`Supabase bucket creation failed: ${createErr.message}`);
        }
      }
      return true;
    })().catch((err) => {
      bucketReadyPromise = null;
      throw err;
    });
  }

  return bucketReadyPromise;
}

function parseImageDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;

  const subtype = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
  const ext = subtype === 'jpeg' ? 'jpg' : subtype;
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

  if (buffer.length < 200 || buffer.length > MAX_IMAGE_BYTES) {
    return null;
  }

  return {
    buffer,
    contentType: `image/${subtype}`,
    ext,
  };
}

async function uploadFaceImage(dataUrl, folder = 'registrations') {
  const parsed = parseImageDataUrl(dataUrl);
  if (!parsed) {
    const err = new Error('Uploaded image must be a compressed JPEG/PNG/WebP under 450 KB.');
    err.statusCode = 400;
    throw err;
  }

  const client = getSupabaseAdmin();
  if (!client) {
    // Allow local/E2E runs without Supabase Storage credentials
    return null;
  }

  await ensureBucketExists();

  const safeFolder = String(folder || 'registrations').replace(/[^a-z0-9_-]/gi, '');
  const objectPath = `${safeFolder}/${crypto.randomUUID()}.${parsed.ext}`;
  const { error } = await client.storage
    .from(env.supabase.bucket)
    .upload(objectPath, parsed.buffer, {
      contentType: parsed.contentType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Failed to store verification photo in Supabase Storage: ${error.message}`);
  }

  return objectPath;
}

async function deleteFaceImage(objectPath) {
  if (!objectPath) return;
  const client = getSupabaseAdmin();
  if (!client) return;

  try {
    await client.storage.from(env.supabase.bucket).remove([objectPath]);
  } catch (err) {
    console.error('Failed to clean up verification photo:', err.message);
  }
}

async function createSignedFaceImageUrl(objectPath, expiresInSeconds = 120) {
  if (!objectPath) return null;
  const client = getSupabaseAdmin();
  if (!client) return null;

  const { data, error } = await client.storage
    .from(env.supabase.bucket)
    .createSignedUrl(objectPath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    console.error('Failed to generate signed URL:', error?.message);
    return null;
  }
  return data.signedUrl;
}

async function downloadFaceImageBuffer(objectPath) {
  if (!objectPath) return null;
  const client = getSupabaseAdmin();
  if (!client) return null;

  const { data, error } = await client.storage
    .from(env.supabase.bucket)
    .download(objectPath);

  if (error || !data) {
    console.error('Failed to download verification photo:', error?.message);
    return null;
  }

  const arrayBuffer = await data.arrayBuffer();
  const extMatch = objectPath.toLowerCase().match(/\.(png|jpeg|jpg|webp)$/);
  const ext = extMatch ? (extMatch[1] === 'jpg' ? 'jpeg' : extMatch[1]) : 'jpeg';
  // ExcelJS addImage natively supports jpeg and png
  if (ext !== 'jpeg' && ext !== 'png') {
    return null;
  }
  return {
    buffer: Buffer.from(arrayBuffer),
    extension: ext,
  };
}

module.exports = {
  isStorageConfigured,
  uploadFaceImage,
  deleteFaceImage,
  createSignedFaceImageUrl,
  downloadFaceImageBuffer,
  parseImageDataUrl,
};
