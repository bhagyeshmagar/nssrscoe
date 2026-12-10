import fs from 'fs';
import path from 'path';
import {
    isR2Enabled,
    deleteObjectFromR2,
    extractR2KeyFromUrl,
} from '../services/storageService';

const uploadsDir = path.resolve(__dirname, '../../uploads');

/**
 * Safely deletes a previously uploaded file from Cloudflare R2 (when configured
 * and URL belongs to R2_PUBLIC_URL) or from the local uploads directory.
 * Silently ignores missing local files (ENOENT) and guards against path traversal.
 */
export const deleteUploadedFile = async (fileUrl: string | null | undefined) => {
    if (!fileUrl) return;

    if (isR2Enabled()) {
        const r2Key = extractR2KeyFromUrl(fileUrl);
        if (r2Key) {
            await deleteObjectFromR2(r2Key).catch((err) => {
                console.error('Failed to delete R2 object:', r2Key, err);
            });
            return;
        }
    }

    if (!fileUrl.startsWith('/uploads/')) return;
    const filename = path.basename(fileUrl);
    if (!filename || filename.startsWith('.')) return;

    const filePath = path.resolve(uploadsDir, filename);
    if (!filePath.startsWith(uploadsDir + path.sep)) return;

    await fs.promises.unlink(filePath).catch((err) => {
        if (err.code !== 'ENOENT') {
            console.error('Failed to delete file:', filePath, err);
        }
    });
};
