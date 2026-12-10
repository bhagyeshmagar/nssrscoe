import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import app from '../index';
import { db } from '../db/index';
import bcrypt from 'bcryptjs';
import * as schema from '../db/schema';

// We import the mock instance
vi.mock('../db/index');

describe('Auth API Integration Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('POST /api/auth/login', () => {
        it('should return 400 if validation fails', async () => {
            const res = await request(app)
                .post('/api/auth/login')
                .send({ email: 'not-an-email' });

            expect(res.status).toBe(400);
            expect(res.body.message).toContain('required');
        });

        it('should return 401 for non-existent user', async () => {
            // Admin login does: .select().from().where().limit(1)
            // Volunteer login does: .select().from().innerJoin().where()
            const mockLimit = vi.fn().mockResolvedValue([]);
            const mockWhereResult: any = Promise.resolve([]);
            mockWhereResult.limit = mockLimit;
            const mockWhere = vi.fn().mockReturnValue(mockWhereResult);
            const mockInnerJoin = vi.fn().mockReturnValue({ where: mockWhere });
            const mockFrom = vi.fn().mockReturnValue({ innerJoin: mockInnerJoin, where: mockWhere });
            const mockSelect = vi.fn().mockReturnValue({ from: mockFrom });
            (db.select as any) = mockSelect;

            const res = await request(app)
                .post('/api/auth/login')
                .send({ email: 'test@example.com', password: 'password123' });

            expect(res.status).toBe(401);
            expect(res.body.message).toBe('Invalid credentials.');
        });

        it('should login successfully for valid user', async () => {
            const hashedPassword = await bcrypt.hash('password123', 10);
            const mockUser = {
                id: 1,
                email: 'test@example.com',
                passwordHash: hashedPassword,
                role: 'volunteer',
                isActive: true
            };
            // Login checks admin first (.from().where().limit(1)), then volunteer
            // with a join (.from().innerJoin().where()). Wire both paths.
            const mockAdminLimit = vi.fn().mockResolvedValue([]);           // admin not found
            const mockAdminWhere = vi.fn().mockReturnValue({ limit: mockAdminLimit });
            const mockAdminFrom = vi.fn().mockReturnValue({ where: mockAdminWhere });

            const mockVolWhere = vi.fn().mockResolvedValue([{             // volunteer found
                volunteer: mockUser,
                ay: { isLocked: false, isArchived: false },
            }]);
            const mockVolInnerJoin = vi.fn().mockReturnValue({ where: mockVolWhere });
            const mockVolFrom = vi.fn().mockReturnValue({ innerJoin: mockVolInnerJoin, where: mockVolWhere });

            // select() is called twice; first call → admin path, second → volunteer path
            (db.select as any) = vi.fn()
                .mockReturnValueOnce({ from: mockAdminFrom })
                .mockReturnValueOnce({ from: mockVolFrom });

            const res = await request(app)
                .post('/api/auth/login')
                .send({ email: 'test@example.com', password: 'password123' });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.data).toHaveProperty('token');
            expect(res.body.data.role).toBe('volunteer');
        });
    });
});
