import {
  S3Client,
  PutObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

export const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY
  }
});

export async function uploadThumbnailToR2(key, buffer, contentType = 'image/webp') {
  await r2Client.send(
    new PutObjectCommand({
      Bucket: env.R2_PUBLIC_BUCKET,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable'
    })
  );
  return `${env.r2PublicBaseUrl}/${key}`;
}

export async function uploadOriginalToR2(key, buffer, contentType) {
  await r2Client.send(
    new PutObjectCommand({
      Bucket: env.R2_PRIVATE_BUCKET,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'private, no-store'
    })
  );
}

export async function createPresignedOriginalUrl(key, displayFilename, expiresIn = 60) {
  const safeAsciiName = displayFilename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'photo.jpg';
  const encodedUtf8Name = encodeURIComponent(displayFilename);

  const command = new GetObjectCommand({
    Bucket: env.R2_PRIVATE_BUCKET,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${safeAsciiName}"; filename*=UTF-8''${encodedUtf8Name}`
  });

  return getSignedUrl(r2Client, command, { expiresIn });
}

export async function deleteKeysInBatches(bucket, keys) {
  const validKeys = keys.filter(Boolean);
  if (validKeys.length === 0) {
    return { deletedCount: 0, failedKeys: [] };
  }

  const BATCH_SIZE = 1000; // S3 / Cloudflare R2 DeleteObjects hard limit per call
  let deletedCount = 0;
  const failedKeys = [];

  for (let i = 0; i < validKeys.length; i += BATCH_SIZE) {
    const chunk = validKeys.slice(i, i + BATCH_SIZE);
    const response = await r2Client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: chunk.map((Key) => ({ Key })),
          Quiet: false
        }
      })
    );

    deletedCount += response.Deleted?.length ?? 0;

    if (response.Errors?.length) {
      for (const err of response.Errors) {
        failedKeys.push({
          bucket,
          key: err.Key,
          code: err.Code,
          message: err.Message
        });
      }
    }
  }

  return { deletedCount, failedKeys };
}

export async function deleteAlbumObjectsFromR2(photos) {
  const thumbKeys = photos.map((p) => p.r2Keys?.thumb).filter(Boolean);
  const fullKeys = photos.map((p) => p.r2Keys?.full).filter(Boolean);

  if (env.R2_PUBLIC_BUCKET === env.R2_PRIVATE_BUCKET) {
    return deleteKeysInBatches(env.R2_PRIVATE_BUCKET, [...thumbKeys, ...fullKeys]);
  }

  const [thumbResult, fullResult] = await Promise.all([
    deleteKeysInBatches(env.R2_PUBLIC_BUCKET, thumbKeys),
    deleteKeysInBatches(env.R2_PRIVATE_BUCKET, fullKeys)
  ]);

  return {
    deletedCount: thumbResult.deletedCount + fullResult.deletedCount,
    failedKeys: [...thumbResult.failedKeys, ...fullResult.failedKeys]
  };
}