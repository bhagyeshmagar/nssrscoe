import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../index';

describe('Server Health Check', () => {
    it('should return 200 OK with database and storage status from /api/health', async () => {
        const response = await request(app).get('/api/health');

        expect(response.status).toBe(200);
        expect(response.body.status).toBe('ok');
        expect(['postgres', 'memory']).toContain(response.body.database);
        expect(['neon', 'r2', 'local']).toContain(response.body.storage);
        expect(typeof response.body.uptime).toBe('number');
    });

    it('should return 404 for unknown API routes', async () => {
        const response = await request(app).get('/api/random-unknown-route-12345');

        expect(response.status).toBe(404);
    });
});
