import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import rateLimit from 'express-rate-limit';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import {
    getStorageBackendName,
    isObjectStorageEnabled,
    uploadStreamToStorage,
    deleteObjectFromStorage,
} from '../services/storageService';

const router = Router();

// ── Storage backend ───────────────────────────────────────────────────────────
// Production / Neon (AWS_* or R2_* env vars set): stream directly to S3-compatible object storage.
// Dev / Preview (unset): fall back to local disk so offline dev needs no bucket credentials.

const uploadsDir = path.resolve(__dirname, '../../uploads');
const USE_OBJECT_STORAGE = isObjectStorageEnabled();
const storageBackend = getStorageBackendName();

if (!USE_OBJECT_STORAGE) {
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    console.log('[upload] Object storage not configured — using local disk storage');
} else {
    console.log(`[upload] Object storage enabled (${storageBackend})`);
}

// Shared filename generator
const buildObjectKey = (file: Express.Multer.File): string => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname).toLowerCase();
    return `${file.fieldname}-${uniqueSuffix}${ext}`;
};

// S3-compatible object storage engine (Neon Object Storage / Cloudflare R2)
const objectStorageEngine: multer.StorageEngine = {
    _handleFile(_req: any, file: any, cb: any) {
        const key = buildObjectKey(file);
        uploadStreamToStorage(file.stream, key, file.mimetype)
            .then(({ url, size }) => cb(null, { filename: key, url, size }))
            .catch(cb);
    },
    _removeFile(_req: any, file: any, cb: any) {
        if (!file?.filename) return cb(null);
        deleteObjectFromStorage(file.filename).then(() => cb(null)).catch(cb);
    },
};

// Local disk storage engine (dev fallback)
const diskEngine = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => cb(null, buildObjectKey(file)),
});

// Allowed extension → MIME pairs (both must match)
const ALLOWED_TYPES: Record<string, string> = {
    '.jpeg': 'image/jpeg',
    '.jpg':  'image/jpeg',
    '.png':  'image/png',
    '.gif':  'image/gif',
    '.webp': 'image/webp',
    '.mp4':  'video/mp4',
    '.webm': 'video/webm',
    '.mov':  'video/quicktime',
    '.avi':  'video/x-msvideo',
    '.pdf':  'application/pdf',
    '.doc':  'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.ppt':  'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.xls':  'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.txt':  'text/plain',
    '.csv':  'text/csv',
};

const fileFilter = (_req: Express.Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const expectedMime = ALLOWED_TYPES[ext];
    if (expectedMime && file.mimetype === expectedMime) return cb(null, true);
    if (ext === '.jpg' && file.mimetype === 'image/jpg') return cb(null, true);
    cb(new Error('Only allowed file types are accepted (images, videos, documents).'));
};

const upload = multer({
    storage: USE_OBJECT_STORAGE ? objectStorageEngine : diskEngine,
    fileFilter,
    limits: { fileSize: 100 * 1024 * 1024 },
});

// Strict rate limiter for uploads — prevents DoS from bulk large file uploads
const uploadRateLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    max: 50,
    message: { success: false, message: 'Too many file uploads. Please wait a few minutes before trying again.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// All upload routes require authentication
router.use(authenticateToken);

// Upload single file
router.post('/single', uploadRateLimiter, (req, res) => {
    upload.single('file')(req, res, (err: any) => {
        if (err) {
            console.error('[upload] Error:', err);
            if (err instanceof multer.MulterError) {
                if (err.code === 'LIMIT_FILE_SIZE') {
                    return res.status(400).json({ success: false, message: 'File too large. Maximum size is 100 MB.' });
                }
                return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
            }
            return res.status(400).json({ success: false, message: err.message || 'Error uploading file.' });
        }

        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded.' });
        }

        // Custom size enforcement: 10MB limit for non-videos
        const isVideo = req.file.mimetype.startsWith('video/');
        if (!isVideo && req.file.size > 10 * 1024 * 1024) {
            if (USE_OBJECT_STORAGE) {
                deleteObjectFromStorage(req.file.filename).catch(e => console.error('Cleanup error', e));
            } else {
                fs.promises.unlink((req.file as any).path).catch(e => console.error('Cleanup error', e));
            }
            return res.status(400).json({ success: false, message: 'File too large. Maximum size for non-video files is 10 MB.' });
        }

        const url = USE_OBJECT_STORAGE
            ? (req.file as any).url
            : `/uploads/${req.file.filename}`;

        return res.json({
            success: true,
            data: {
                url,
                filename: req.file.filename,
                originalName: req.file.originalname,
                size: req.file.size,
            }
        });
    });
});

// Upload multiple files
router.post('/multiple', uploadRateLimiter, (req, res) => {
    upload.array('files', 10)(req, res, (err: any) => {
        if (err) {
            console.error('[upload] Error:', err);
            if (err instanceof multer.MulterError) {
                if (err.code === 'LIMIT_FILE_SIZE') {
                    return res.status(400).json({ success: false, message: 'File too large. Maximum size is 100 MB.' });
                }
                if (err.code === 'LIMIT_FILE_COUNT') {
                    return res.status(400).json({ success: false, message: 'Too many files. Maximum is 10 files per request.' });
                }
                return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
            }
            return res.status(400).json({ success: false, message: err.message || 'Error uploading files.' });
        }

        if (!req.files || (req.files as Express.Multer.File[]).length === 0) {
            return res.status(400).json({ success: false, message: 'No files uploaded.' });
        }

        const uploadedFiles = req.files as Express.Multer.File[];

        // Custom size enforcement: 10MB limit for non-videos
        const overLimitFiles = uploadedFiles.filter(f => !f.mimetype.startsWith('video/') && f.size > 10 * 1024 * 1024);
        if (overLimitFiles.length > 0) {
            if (USE_OBJECT_STORAGE) {
                Promise.all(uploadedFiles.map(f => deleteObjectFromStorage(f.filename).catch(e => console.error('Cleanup error', e))));
            } else {
                Promise.all(uploadedFiles.map(f => fs.promises.unlink((f as any).path).catch(e => console.error('Cleanup error', e))));
            }
            return res.status(400).json({ success: false, message: 'One or more files are too large. Maximum size for non-video files is 10 MB.' });
        }

        const files = uploadedFiles.map(file => ({
            url: USE_OBJECT_STORAGE ? (file as any).url : `/uploads/${file.filename}`,
            filename: file.filename,
            originalName: file.originalname,
            size: file.size,
        }));

        return res.json({ success: true, data: { files } });
    });
});

// Delete a file — sanitise filename to prevent path traversal
router.delete('/:filename', requireAdmin, async (req, res) => {
    const rawFilename = Array.isArray(req.params.filename) ? req.params.filename[0] : req.params.filename;
    const filename = path.basename(rawFilename);

    if (!filename || filename !== rawFilename || filename.startsWith('.')) {
        return res.status(400).json({ success: false, message: 'Invalid filename.' });
    }

    try {
        if (USE_OBJECT_STORAGE) {
            await deleteObjectFromStorage(filename);
        } else {
            const filePath = path.resolve(uploadsDir, filename);
            if (!filePath.startsWith(uploadsDir + path.sep)) {
                return res.status(400).json({ success: false, message: 'Invalid filename.' });
            }
            if (!fs.existsSync(filePath)) {
                return res.status(404).json({ success: false, message: 'File not found.' });
            }
            await fs.promises.unlink(filePath);
        }
        return res.json({ success: true, message: 'File deleted successfully.' });
    } catch (err) {
        console.error('[upload] Delete error:', err);
        return res.status(500).json({ success: false, message: 'Failed to delete file.' });
    }
});

export default router;
