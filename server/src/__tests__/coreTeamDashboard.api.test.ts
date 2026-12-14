import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../index';
import { db } from '../db/index';
import * as coreTeamDashboardService from '../services/coreTeamDashboardService';

vi.mock('../db/index');

const makeToken = (payload: Record<string, unknown>) =>
    jwt.sign(payload, process.env.JWT_SECRET as string, { expiresIn: '1h' });

const mockVolunteerAyQuery = (row: unknown | null) => {
    const mockLimit = vi.fn().mockResolvedValue(row ? [row] : []);
    const mockWhere = vi.fn().mockReturnValue({ limit: mockLimit });
    const mockInnerJoin = vi.fn().mockReturnValue({ where: mockWhere });
    const mockFrom = vi.fn().mockReturnValue({ innerJoin: mockInnerJoin });
    return { from: mockFrom };
};

const mockAssignmentQuery = (row: unknown | null) => {
    const mockLimit = vi.fn().mockResolvedValue(row ? [row] : []);
    const mockWhere = vi.fn().mockReturnValue({ limit: mockLimit });
    const mockInnerJoin = vi.fn().mockReturnValue({ where: mockWhere });
    const mockFrom = vi.fn().mockReturnValue({ innerJoin: mockInnerJoin });
    return { from: mockFrom };
};

describe('Core Team Dashboard API Integration Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns 200 for a core team volunteer in their unlocked AY even if another AY isCurrent', async () => {
        const token = makeToken({ id: 1, email: 'vol@example.com', role: 'volunteer' });

        (db.select as any) = vi.fn()
            .mockReturnValueOnce(
                mockVolunteerAyQuery({
                    academicYearId: 1,
                    isActive: true,
                    ayLocked: false,
                    ayArchived: false,
                })
            )
            .mockReturnValueOnce(
                mockAssignmentQuery({
                    id: 1,
                    department: null,
                    roleCode: 'dept_coord_csbs',
                    roleName: 'Computer Science and Business Systems',
                    category: 'Department Coordinators',
                })
            );

        const deptSpy = vi
            .spyOn(coreTeamDashboardService, 'getDepartmentVolunteers')
            .mockResolvedValue([{ id: 1, name: 'Bhagyesh Magar' } as any]);

        const res = await request(app)
            .get('/api/core-team-dashboard/dashboard')
            .set('Authorization', `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.volunteers).toHaveLength(1);
        expect(deptSpy).toHaveBeenCalledWith(1, 'Computer Science and Business Systems');
    });

    it('returns 403 (never 401 logout) when volunteer has no core team assignment', async () => {
        const token = makeToken({ id: 99, email: 'other@example.com', role: 'volunteer' });

        (db.select as any) = vi.fn()
            .mockReturnValueOnce(
                mockVolunteerAyQuery({
                    academicYearId: 1,
                    isActive: true,
                    ayLocked: false,
                    ayArchived: false,
                })
            )
            .mockReturnValueOnce(mockAssignmentQuery(null));

        const res = await request(app)
            .get('/api/core-team-dashboard/dashboard')
            .set('Authorization', `Bearer ${token}`);

        expect(res.status).toBe(403);
    });

    it('returns 403 (never 401 logout) for locked AY or non-volunteer roles', async () => {
        const volToken = makeToken({ id: 1, email: 'vol@example.com', role: 'volunteer' });
        (db.select as any) = vi.fn().mockReturnValueOnce(
            mockVolunteerAyQuery({
                academicYearId: 1,
                isActive: true,
                ayLocked: true,
                ayArchived: false,
            })
        );

        const lockedRes = await request(app)
            .get('/api/core-team-dashboard/dashboard')
            .set('Authorization', `Bearer ${volToken}`);
        expect(lockedRes.status).toBe(403);

        const adminToken = makeToken({ id: 1, username: 'admin', role: 'admin', isSuperadmin: false });
        const adminRes = await request(app)
            .get('/api/core-team-dashboard/dashboard')
            .set('Authorization', `Bearer ${adminToken}`);
        expect(adminRes.status).toBe(403);
    });
});
