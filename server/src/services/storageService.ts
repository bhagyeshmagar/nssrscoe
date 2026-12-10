import path from 'path';
import { PassThrough, Readable } from 'stream';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';

interface R2Config {
    endpoint: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
    publicBaseUrl: string;
}

const getR2Config = (): R2Config | null => {
    const accountId = process.env.R2_ACCOUNT_ID?.trim();
    const explicitEndpoint = process.env.R2_ENDPOINT?.trim();
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
    const bucket = (process.env.R2_BUCKET_NAME || 'nss-uploads').trim();
    const rawPublicUrl = process.env.R2_PUBLIC_URL?.trim();

    const endpoint = explicitEndpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

    if (!endpoint || !accessKeyId || !secretAccessKey || !bucket || !rawPublicUrl) {
        return null;
    }

    return {
        endpoint,
        accessKeyId,
        secretAccessKey,
        bucket,
        publicBaseUrl: rawPublicUrl.replace(/\/+$/, ''),
    };
};

const r2Config = getR2Config();

const r2Client = r2Config
    ? new S3Client({
          region: 'auto',
          endpoint: r2Config.endpoint,
          credentials: {
              accessKeyId: r2Config.accessKeyId,
              secretAccessKey: r2Config.secretAccessKey,
          },
      })
    : null;

export const isR2Enabled = (): boolean => Boolean(r2Client && r2Config);

export const getStorageBackendName = (): 'r2' | 'local' => (isR2Enabled() ? 'r2' : 'local');

export const getR2PublicUrl = (key: string): string => {
    if (!r2Config) throw new Error('Cloudflare R2 is not configured');
    return `${r2Config.publicBaseUrl}/${encodeURIComponent(key)}`;
};

export const uploadStreamToR2 = async (
    stream: Readable,
    key: string,
    contentType: string
): Promise<{ url: string; size: number }> => {
    if (!r2Client || !r2Config) {
        throw new Error('Cloudflare R2 is not configured');
    }

    let size = 0;
    const counter = new PassThrough();
    counter.on('data', (chunk: Buffer) => {
        size += chunk.length;
    });

    stream.pipe(counter);

    const uploader = new Upload({
        client: r2Client,
        params: {
            Bucket: r2Config.bucket,
            Key: key,
            Body: counter,
            ContentType: contentType,
            CacheControl: 'public, max-age=31536000, immutable',
        },
    });

    await uploader.done();

    return {
        url: getR2PublicUrl(key),
        size,
    };
};

export const deleteObjectFromR2 = async (key: string): Promise<void> => {
    if (!r2Client || !r2Config) return;
    await r2Client.send(
        new DeleteObjectCommand({
            Bucket: r2Config.bucket,
            Key: key,
        })
    );
};

export const extractR2KeyFromUrl = (fileUrl: string): string | null => {
    if (!r2Config) return null;
    const prefix = `${r2Config.publicBaseUrl}/`;
    if (!fileUrl.startsWith(prefix)) return null;
    const rawKey = fileUrl.slice(prefix.length).split('?')[0];
    try {
        const decoded = decodeURIComponent(rawKey);
        const safeKey = path.basename(decoded);
        return safeKey && safeKey === decoded && !safeKey.startsWith('.') ? safeKey : null;
    } catch {
        return null;
    }
};
