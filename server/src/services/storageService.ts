import path from 'path';
import { PassThrough, Readable } from 'stream';
import {
    S3Client,
    GetObjectCommand,
    DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';

export type StorageBackendName = 'neon' | 'r2' | 'local';

interface ObjectStorageConfig {
    provider: 'neon' | 'r2';
    endpoint: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
    forcePathStyle: boolean;
    publicBaseUrl: string | null;
}

const getObjectStorageConfig = (): ObjectStorageConfig | null => {
    // 1. Neon Object Storage (AWS-standard env vars injected by `neon deploy` / `neon env pull`)
    const awsEndpoint = process.env.AWS_ENDPOINT_URL_S3?.trim();
    const awsAccessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
    const awsSecretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
    const awsRegion = (process.env.AWS_REGION || 'us-east-1').trim();
    const neonBucket = (
        process.env.NEON_STORAGE_BUCKET ||
        process.env.AWS_S3_BUCKET ||
        'uploads'
    ).trim();

    if (awsEndpoint && awsAccessKeyId && awsSecretAccessKey && neonBucket) {
        return {
            provider: 'neon',
            endpoint: awsEndpoint,
            region: awsRegion,
            accessKeyId: awsAccessKeyId,
            secretAccessKey: awsSecretAccessKey,
            bucket: neonBucket,
            // Neon Object Storage requires path-style addressing
            forcePathStyle: true,
            // Bucket in neon.ts defaults to "private", so serve objects via Express `/uploads/:key`
            publicBaseUrl: null,
        };
    }

    // 2. Cloudflare R2 fallback (for R2_* deployments)
    const accountId = process.env.R2_ACCOUNT_ID?.trim();
    const explicitEndpoint = process.env.R2_ENDPOINT?.trim();
    const r2AccessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
    const r2SecretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
    const r2Bucket = (process.env.R2_BUCKET_NAME || 'nss-uploads').trim();
    const rawPublicUrl = process.env.R2_PUBLIC_URL?.trim();

    const r2Endpoint =
        explicitEndpoint ||
        (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

    if (r2Endpoint && r2AccessKeyId && r2SecretAccessKey && r2Bucket && rawPublicUrl) {
        return {
            provider: 'r2',
            endpoint: r2Endpoint,
            region: 'auto',
            accessKeyId: r2AccessKeyId,
            secretAccessKey: r2SecretAccessKey,
            bucket: r2Bucket,
            forcePathStyle: false,
            publicBaseUrl: rawPublicUrl.replace(/\/+$/, ''),
        };
    }

    return null;
};

const storageConfig = getObjectStorageConfig();

const s3Client = storageConfig
    ? new S3Client({
          region: storageConfig.region,
          endpoint: storageConfig.endpoint,
          forcePathStyle: storageConfig.forcePathStyle,
          credentials: {
              accessKeyId: storageConfig.accessKeyId,
              secretAccessKey: storageConfig.secretAccessKey,
          },
      })
    : null;

export const isObjectStorageEnabled = (): boolean => Boolean(s3Client && storageConfig);
export const isR2Enabled = isObjectStorageEnabled;

export const getStorageBackendName = (): StorageBackendName =>
    storageConfig ? storageConfig.provider : 'local';

export const getObjectUrl = (key: string): string => {
    if (storageConfig?.publicBaseUrl) {
        return `${storageConfig.publicBaseUrl}/${encodeURIComponent(key)}`;
    }
    return `/uploads/${encodeURIComponent(key)}`;
};

export const uploadStreamToStorage = async (
    stream: Readable,
    key: string,
    contentType: string
): Promise<{ url: string; size: number }> => {
    if (!s3Client || !storageConfig) {
        throw new Error('Object storage is not configured');
    }

    let size = 0;
    const counter = new PassThrough();
    counter.on('data', (chunk: Buffer) => {
        size += chunk.length;
    });

    stream.pipe(counter);

    const uploader = new Upload({
        client: s3Client,
        params: {
            Bucket: storageConfig.bucket,
            Key: key,
            Body: counter,
            ContentType: contentType,
            CacheControl: 'public, max-age=31536000, immutable',
        },
    });

    await uploader.done();

    return {
        url: getObjectUrl(key),
        size,
    };
};

export const uploadStreamToR2 = uploadStreamToStorage;

export const getObjectFromStorage = async (
    key: string
): Promise<{
    body: Readable;
    contentType?: string;
    contentLength?: number;
} | null> => {
    if (!s3Client || !storageConfig) return null;

    try {
        const res = await s3Client.send(
            new GetObjectCommand({
                Bucket: storageConfig.bucket,
                Key: key,
            })
        );
        if (!res.Body) return null;

        const body =
            typeof (res.Body as any).pipe === 'function'
                ? (res.Body as Readable)
                : Readable.fromWeb((res.Body as any));

        return {
            body,
            contentType: res.ContentType,
            contentLength: res.ContentLength,
        };
    } catch (err: any) {
        if (err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) {
            return null;
        }
        throw err;
    }
};

export const deleteObjectFromStorage = async (key: string): Promise<void> => {
    if (!s3Client || !storageConfig) return;
    await s3Client.send(
        new DeleteObjectCommand({
            Bucket: storageConfig.bucket,
            Key: key,
        })
    );
};

export const deleteObjectFromR2 = deleteObjectFromStorage;

export const extractStorageKeyFromUrl = (fileUrl: string): string | null => {
    let rawKey: string | null = null;

    if (storageConfig?.publicBaseUrl) {
        const prefix = `${storageConfig.publicBaseUrl}/`;
        if (fileUrl.startsWith(prefix)) {
            rawKey = fileUrl.slice(prefix.length).split('?')[0];
        }
    }

    if (!rawKey && fileUrl.startsWith('/uploads/')) {
        rawKey = fileUrl.slice('/uploads/'.length).split('?')[0];
    }

    if (!rawKey) return null;

    try {
        const decoded = decodeURIComponent(rawKey);
        const safeKey = path.basename(decoded);
        return safeKey && safeKey === decoded && !safeKey.startsWith('.') ? safeKey : null;
    } catch {
        return null;
    }
};

export const extractR2KeyFromUrl = extractStorageKeyFromUrl;
