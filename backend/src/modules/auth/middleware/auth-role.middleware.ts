import {type RequestHandler} from 'express';

import {type Role} from '../../../generated/prisma/client.js';

// Creates middleware that requires at least one of the specified roles
export function createRequireAnyRole(
    ...allowedRoles: [Role, ...Role[]]
): RequestHandler {

    return (_req, res, next) => {
        const principal = res.locals.sessionPrincipal;

        if (!principal) {
            res.status(401).json({code: 'AUTHENTICATION_REQUIRED'});
            return;
        }

        if (!allowedRoles.some(role => principal.roles.includes(role))) {
            res.status(403).json({code: 'INSUFFICIENT_PERMISSIONS'});
            return;
        }

        next();
    };
}