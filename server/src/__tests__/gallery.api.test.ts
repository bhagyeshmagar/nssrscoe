import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import app from '../index';
import { db } from '../db/index';

vi.mock('../db/index');
vi.mock('../middleware/auth', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../middleware/auth')>();
    return {
        ...actual,
        authenticateToken: (req: any, res: any, next: any) => {
            req.user = { id: 1, role: 'admin' };
            next();
        },
        requireAdmin: (req: any, res: any, next: any) => next(),
    };
});

describe('Gallery API Integration Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('GET /api/gallery', () => {
        it('should return all gallery items', async () => {
            const mockGallery = [
                { id: 1, title: 'Camp Photo', imageUrl: '/uploads/img1.jpg', description: 'Camp' }
            ];

            const mockOrderBy = vi.fn().mockResolvedValue(mockGallery);
            const mockWhere = vi.fn().mockReturnValue({ orderBy: mockOrderBy });
            const mockFrom = vi.fn().mockReturnValue({ where: mockWhere });
            const mockSelect = vi.fn().mockReturnValue({ from: mockFrom });
            (db.select as any) = mockSelect;

            const res = await request(app).get('/api/gallery');

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.data).toHaveLength(1);
            expect(res.body.data[0].title).toBe('Camp Photo');
        });
    });

    describe('POST /api/gallery', () => {
        it('should create a gallery item as admin', async () => {
            const newItem = { title: 'New Photo', url: '/uploads/new.jpg', type: 'image', description: 'New' };
            
            const mockReturning = vi.fn().mockResolvedValue([{ id: 2, ...newItem }]);
            const mockValues = vi.fn().mockReturnValue({ returning: mockReturning });
            (db.insert as any) = vi.fn().mockReturnValue({ values: mockValues });

            const res = await request(app)
                .post('/api/gallery')
                .set('Authorization', 'Bearer fake-token')
                .send(newItem);

            expect(res.status).toBe(201);
            expect(res.body.success).toBe(true);
            expect(res.body.data.title).toBe('New Photo');
        });

        it('should accept valid YouTube and Instagram video links', async () => {
            const ytItem = {
                title: 'NSS Camp Highlights',
                url: 'https://youtu.be/dQw4w9WgXcQ?si=test',
                type: 'video',
                description: 'Highlights',
            };
            const mockReturning = vi.fn().mockResolvedValue([{
                id: 3,
                ...ytItem,
                url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            }]);
            const mockValues = vi.fn().mockReturnValue({ returning: mockReturning });
            (db.insert as any) = vi.fn().mockReturnValue({ values: mockValues });

            const ytRes = await request(app)
                .post('/api/gallery')
                .set('Authorization', 'Bearer fake-token')
                .send(ytItem);

            expect(ytRes.status).toBe(201);
            expect(mockValues).toHaveBeenCalledWith(expect.objectContaining({
                url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                type: 'video',
            }));

            const igRes = await request(app)
                .post('/api/gallery')
                .set('Authorization', 'Bearer fake-token')
                .send({
                    title: 'NSS Reel',
                    url: 'https://www.instagram.com/reel/CxYz123AbCd/?igsh=123',
                    type: 'video',
                });

            expect(igRes.status).toBe(201);
            expect(mockValues).toHaveBeenCalledWith(expect.objectContaining({
                url: 'https://www.instagram.com/reel/CxYz123AbCd/',
                type: 'video',
            }));
        });

        it('should reject non-YouTube/Instagram links for videos', async () => {
            const res = await request(app)
                .post('/api/gallery')
                .set('Authorization', 'Bearer fake-token')
                .send({
                    title: 'Bad Video',
                    url: 'https://evil.example.com/video.mp4',
                    type: 'video',
                });

            expect(res.status).toBe(400);
            expect(res.body.success).toBe(false);
        });
    });

    describe('DELETE /api/gallery/:id', () => {
        it('should delete a gallery item as admin', async () => {
            const mockLimit = vi.fn().mockResolvedValue([{ submittedById: 1 }]);
            const mockWhere = vi.fn().mockReturnValue({ limit: mockLimit });
            const mockFrom = vi.fn().mockReturnValue({ where: mockWhere });
            const mockSelect = vi.fn().mockReturnValue({ from: mockFrom });
            (db.select as any) = mockSelect;
            
            // Mock delete
            (db.delete as any) = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) });

            const res = await request(app)
                .delete('/api/gallery/1')
                .set('Authorization', 'Bearer fake-token');

            expect(res.status).toBe(204);
        });
    });
});
