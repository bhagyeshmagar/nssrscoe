import { Request, Response, NextFunction } from 'express';
import { db } from '../db';
import { academicYears, coreTeamAssignments, coreTeamRoles, volunteers } from '../db/schema';
import { eq, and } from 'drizzle-orm';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';
import { AuthRequest } from './auth';

import { Department } from '../lib/db-constants';

export interface CoreTeamAuthRequest extends AuthRequest {
    coreTeam?: {
        assignmentId: number;
        roleCode: string;
        roleName: string;
        department?: Department;
        academicYearId: number;
    };
}

export const requireCoreTeamRole = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const authReq = req as CoreTeamAuthRequest;
        if (!authReq.user) {
            throw new UnauthorizedError('Authentication required');
        }
        if (authReq.user.role !== 'volunteer') {
            throw new ForbiddenError('Volunteer access required.');
        }

        // Resolve the volunteer's own academic year and verify active/unlocked status
        const [volRow] = await db
            .select({
                academicYearId: volunteers.academicYearId,
                isActive: volunteers.isActive,
                ayLocked: academicYears.isLocked,
                ayArchived: academicYears.isArchived,
            })
            .from(volunteers)
            .innerJoin(academicYears, eq(volunteers.academicYearId, academicYears.id))
            .where(eq(volunteers.id, authReq.user.id))
            .limit(1);

        if (!volRow || !volRow.isActive) {
            throw new ForbiddenError('Volunteer account no longer exists or is inactive.');
        }
        if (volRow.ayArchived) {
            throw new ForbiddenError('Your academic year has been archived.');
        }
        if (volRow.ayLocked) {
            throw new ForbiddenError('Your academic year is locked.');
        }

        // Check core team assignment in the volunteer's academic year (not strictly isCurrent,
        // so unlocked prior-AY core teams continue working even after the next AY is opened)
        const [assignment] = await db.select({
            id: coreTeamAssignments.id,
            department: coreTeamAssignments.department,
            roleCode: coreTeamRoles.code,
            roleName: coreTeamRoles.name,
            category: coreTeamRoles.category,
        })
        .from(coreTeamAssignments)
        .innerJoin(coreTeamRoles, eq(coreTeamAssignments.coreTeamRoleId, coreTeamRoles.id))
        .where(and(
            eq(coreTeamAssignments.volunteerId, authReq.user.id),
            eq(coreTeamAssignments.academicYearId, volRow.academicYearId)
        ))
        .limit(1);

        if (!assignment) {
            throw new ForbiddenError('Access denied. You are not assigned to the core team for your academic year.');
        }

        let inferredDept = assignment.department as Department | undefined;
        if (!inferredDept && assignment.category === 'Department Coordinators') {
            inferredDept = assignment.roleName as Department;
        }

        // Attach core team info to user
        authReq.coreTeam = {
            assignmentId: assignment.id,
            roleCode: assignment.roleCode,
            roleName: assignment.roleName,
            department: inferredDept,
            academicYearId: volRow.academicYearId
        };

        next();
    } catch (err) {
        next(err);
    }
};
