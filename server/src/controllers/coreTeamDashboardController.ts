import { Response } from 'express';
import { CoreTeamAuthRequest } from '../middleware/coreTeamAuth';
import { ok, handleError } from '../lib/response';
import { ForbiddenError } from '../lib/errors';
import * as service from '../services/coreTeamDashboardService';

export const getDashboardData = async (req: CoreTeamAuthRequest, res: Response) => {
    try {
        if (!req.coreTeam) throw new ForbiddenError('Core team authorization required.');
        const { department, roleName, academicYearId } = req.coreTeam;

        let volunteers: Awaited<ReturnType<typeof service.getDepartmentVolunteers>> = [];
        if (department) {
            // Dept coordinator — show their department's volunteers
            volunteers = await service.getDepartmentVolunteers(academicYearId, department);
        } else {
            // Portfolio lead — match volunteers who selected this portfolio
            // Pass the full roleName; the service sanitises it
            volunteers = await service.getPortfolioVolunteers(academicYearId, roleName);
        }

        ok(res, { volunteers });
    } catch (err) {
        handleError(res, err);
    }
};
