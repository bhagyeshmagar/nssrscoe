import fs from 'fs';
import path from 'path';
import {
    isObjectStorageEnabled,
    deleteObjectFromStorage,
    extractStorageKeyFromUrl,
} from '../services/storageService';

const uploadsDir = path.resolve(__dirname, '../../uploads');

/**
 * Safely deletes a previously uploaded file from Object Storage (Neon / R2)
 * or from the local uploads directory.
 * Silently ignores missing local files (ENOENT) and guards against path traversal.
 */
export const deleteUploadedFile = async (fileUrl: string | null | undefined) => {
    if (!fileUrl) return;

    if (isObjectStorageEnabled()) {
        const key = extractStorageKeyFromUrl(fileUrl);
        if (key) {
            await deleteObjectFromStorage(key).catch((err) => {
                console.error('Failed to delete object from storage:', key, err);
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
