// Must be set before any I/O is initialized so the libuv thread pool
// is large enough to handle concurrent bcrypt operations without starving
// other async I/O (DB queries, file reads, socket events).
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '16';

import './config/env';
import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import http from 'http';
import authRoutes from './routes/authRoutes';
import eventRoutes from './routes/eventRoutes';
import sliderRoutes from './routes/sliderRoutes';
import galleryRoutes from './routes/galleryRoutes';
import membersRoutes from './routes/membersRoutes';
import settingsRoutes from './routes/settingsRoutes';
import approvalsRoutes from './routes/approvalsRoutes';
import uploadRoutes from './routes/uploadRoutes';
import eventImagesRoutes from './routes/eventImagesRoutes';
import registrationRoutes from './routes/registrationRoutes';
import { errorHandler } from './middleware/errorHandler';
import { initSocket } from './services/socketService'; 
import { startCronJobs } from './services/cronService';
import { checkDbConnection, closeDbPool } from './db';
import {
    getStorageBackendName,
    isObjectStorageEnabled,
    getObjectFromStorage,
} from './services/storageService';

// New AY-scoped route imports
import academicYearRoutes from './routes/academicYearRoutes';
import volunteerRoutes, { ayVolunteerRouter } from './routes/volunteerRoutes';
import coreTeamRoutes, { ayCoreTeamRouter } from './routes/coreTeamRoutes';
import attendanceRoutes, { ayAttendanceRouter } from './routes/attendanceRoutes';
import specialCampRoutes, { ayCampsRouter } from './routes/specialCampRoutes';
import adminRoutes from './routes/adminRoutes';
import auditRoutes from './routes/auditRoutes';
import activityCalendarRoutes from './routes/activityCalendarRoutes';
import meetingRoutes from './routes/meetingRoutes';
import notificationRoutes from './routes/notificationRoutes';
import coreTeamDashboardRoutes from './routes/coreTeamDashboardRoutes';
import hodRoutes from './routes/hodRoutes';
import emailRoutes from './routes/emailRoutes';
import innovativeIdeaRoutes from './routes/innovativeIdeaRoutes';
import adminInnovativeIdeaRoutes from './routes/adminInnovativeIdeaRoutes';
import achievementRoutes from './routes/achievementRoutes';
import adminAchievementRoutes from './routes/adminAchievementRoutes';
import { apiRateLimiter } from './middleware/rateLimiter';
import { cachePublicData, cacheImmutableFile } from './middleware/cache';

import crypto from 'crypto';
import fs from 'fs';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.warn('[AI Studio] JWT_SECRET not set or shorter than 32 chars — generating ephemeral session secret');
    process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
}

const app: Express = express();
app.set('trust proxy', 1);
const port = Number(process.env.PORT) || 3000;

// Log API requests only (skip static frontend assets)
app.use('/api', (req, res, next) => {
    console.log('[API Request]', req.method, req.originalUrl);
    next();
});

import hpp from 'hpp';
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allow serving images
    contentSecurityPolicy: false,
    frameguard: false, // Allow embedding in AI Studio preview iframe
}));
app.use(hpp()); // Protect against HTTP Parameter Pollution attacks

// CORS configuration — restrict to known origins
const ALLOWED_ORIGINS = (() => {
    const raw = process.env.ALLOWED_ORIGINS || process.env.CLIENT_URL || '';
    return raw.split(',').map(s => s.trim()).filter(Boolean);
})();

app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (e.g. same-origin, mobile apps, curl in dev)
        if (!origin) return callback(null, true);
        // In production only allow whitelisted origins; in dev allow all
        if (process.env.NODE_ENV !== 'production' || ALLOWED_ORIGINS.length === 0) {
            return callback(null, true);
        }
        if (ALLOWED_ORIGINS.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error(`CORS: origin "${origin}" not allowed`));
    },
    credentials: true,
}));

// Global body limit kept small (50kb) to prevent DoS via large payloads on
// unauthenticated public endpoints. Routes that need more (e.g. rich text fields)
// apply their own express.json({ limit: '200kb' }) middleware locally.
app.use(express.json({ limit: '50kb' }));

// Apply general rate limiting to all API routes
app.use('/api', apiRateLimiter);

// Serve uploaded files statically — mark as immutable so browsers and CDNs
// cache them permanently (filenames contain a timestamp so content-changes
// always produce a new URL).
const localUploadsDir = path.join(__dirname, '../uploads');
app.use('/uploads', (req, res, next) => {
    if (isObjectStorageEnabled()) return next();
    cacheImmutableFile(req, res, next);
}, express.static(localUploadsDir));

app.get('/uploads/:filename', async (req: Request, res: Response, next) => {
    if (!isObjectStorageEnabled()) return next();
    const raw = Array.isArray(req.params.filename) ? req.params.filename[0] : req.params.filename;
    const filename = path.basename(raw);
    if (!filename || filename !== raw || filename.startsWith('.')) {
        return res.status(400).json({ success: false, message: 'Invalid filename.' });
    }
    try {
        const obj = await getObjectFromStorage(filename);
        if (!obj) {
            const legacyPath = path.resolve(localUploadsDir, filename);
            if (legacyPath.startsWith(localUploadsDir + path.sep) && fs.existsSync(legacyPath)) {
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                return res.sendFile(legacyPath);
            }
            return res.status(404).json({ success: false, message: 'File not found.' });
        }
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        if (obj.contentType) res.setHeader('Content-Type', obj.contentType);
        if (typeof obj.contentLength === 'number') res.setHeader('Content-Length', String(obj.contentLength));
        req.on('close', () => {
            if (!res.writableEnded) obj.body.destroy();
        });
        obj.body.on('error', next);
        obj.body.pipe(res);
    } catch (err) {
        next(err);
    }
});

app.get('/api/health', async (_req: Request, res: Response) => {
    const database = await checkDbConnection();
    const payload = {
        status: database === 'error' ? 'degraded' : 'ok',
        database,
        storage: getStorageBackendName(),
        uptime: Math.floor(process.uptime()),
    };
    res.status(database === 'error' ? 503 : 200).json(payload);
});

// ── Academic Year — root resource ─────────────────────────────────────────────
app.use('/api/academic-years', academicYearRoutes);

// ── AY-scoped sub-resources (mounted under /api/academic-years/:ayId/...) ─────
// All three use mergeParams so their controllers see req.params.ayId
app.use('/api/academic-years/:ayId/volunteers',    ayVolunteerRouter);
app.use('/api/academic-years/:ayId/core-team',     ayCoreTeamRouter);
app.use('/api/academic-years/:ayId/attendance',    ayAttendanceRouter);
app.use('/api/academic-years/:ayId/special-camps', ayCampsRouter);

// ── Public routes — apply CDN-friendly cache headers ────────────────────────
// These are GET-only endpoints with no auth. At scale a CDN will serve 100K
// users from a single cached origin response.
app.use('/api/events',           cachePublicData, eventRoutes);
app.use('/api/gallery',          cachePublicData, galleryRoutes);
app.use('/api/members',          cachePublicData, membersRoutes);
app.use('/api/achievements',     cachePublicData, achievementRoutes);
app.use('/api/slider',           cachePublicData, sliderRoutes);
app.use('/api/hod-contacts',     cachePublicData, hodRoutes);
app.use('/api/innovative-ideas', cachePublicData, innovativeIdeaRoutes);

// ── Auth, admin, and private routes (no public caching) ──────────────────────
app.use('/api/auth',          authRoutes);
app.use('/api/admins',        adminRoutes);
app.use('/api/audit-logs',    auditRoutes);
app.use('/api/settings',      settingsRoutes);
app.use('/api/approvals',     approvalsRoutes);
app.use('/api/upload',        uploadRoutes);
app.use('/api/event-images',  eventImagesRoutes);
app.use('/api/registrations', registrationRoutes);
app.use('/api/activity-calendar', activityCalendarRoutes);
app.use('/api/volunteers',    volunteerRoutes);     // /me, /me/profile, /me/password, /public, /experiences
app.use('/api/core-team',     coreTeamRoutes);      // /roles
app.use('/api/attendance',    attendanceRoutes);    // /sessions/:id, /sessions/:id/records
app.use('/api/special-camps', specialCampRoutes);   // /:campId, /:campId/participants, /:campId/finalize
app.use('/api/core-team-dashboard', coreTeamDashboardRoutes);
app.use('/api',               meetingRoutes);       // handles both /academic-years/:ayId/meetings and /meetings/:id
app.use('/api',               notificationRoutes);  // handles /volunteers/me/notifications
app.use('/api/email',         emailRoutes);         // email logs, stats, send-report
app.use('/api/admin/innovative-ideas', adminInnovativeIdeaRoutes);
app.use('/api/admin/achievements',     adminAchievementRoutes);

// Serve Frontend SPA from built client/dist
const clientBuildPath = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(path.join(clientBuildPath, 'index.html'))) {
    app.use(express.static(clientBuildPath));
    app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
            return next();
        }
        res.sendFile(path.join(clientBuildPath, 'index.html'));
    });
} else {
    app.get('/', (_req: Request, res: Response) => {
        res.send('Express + TypeScript Server is running');
    });
}

// Error handling middleware
app.use(errorHandler);

export const server = http.createServer(app);

// Initialize Socket.io
initSocket(server);

// Start Cron Jobs
if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    startCronJobs();
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    server.listen(port, '0.0.0.0', async () => {
        console.log(`⚡️[server]: Server is running at http://0.0.0.0:${port}`);
    });

    const shutdown = async (signal: string) => {
        console.log(`[server] Received ${signal} — closing HTTP server and DB pool...`);
        server.close(async () => {
            await closeDbPool().catch(() => {});
            process.exit(0);
        });
    };

    process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
    process.on('SIGINT', () => { void shutdown('SIGINT'); });
}

export default app;
