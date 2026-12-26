import {type RequestHandler} from 'express';

import {type SessionCookie} from '../http/session-cookie.js';
import {type SessionPrincipal, type SessionService} from '../services/session.service.js';

declare module 'express-serve-static-core' {

    interface Locals {
        sessionPrincipal?: SessionPrincipal;
    }
}

// Creates middleware that requires a valid authentication session
export function createRequireSession(
    sessionService: Pick<SessionService, 'validateSession'>,
    sessionCookie: SessionCookie
): RequestHandler {

    return async (req, res, next) => {

        const token = sessionCookie.read(req);

        if (token === null) {
            res.status(401).json({code: 'AUTHENTICATION_REQUIRED'});
            return;
        }

        const principal = await sessionService.validateSession(token);

        if (principal === null) {
            sessionCookie.clear(res);

            res.status(401).json({code: 'AUTHENTICATION_REQUIRED'});
            return;
        }

        // Makes the authenticated user available to subsequent handlers
        res.locals.sessionPrincipal = principal;

        next();
    };
}

// Requires an authenticated account with full access
export const requireFullAccess: RequestHandler = (_req, res, next) => {

    const principal = res.locals.sessionPrincipal;

    if (!principal) {
        res.status(401).json({code: 'AUTHENTICATION_REQUIRED'});
        return;
    }

    if (principal.access !== 'FULL') {
        res.status(403).json({code: 'FULL_ACCESS_REQUIRED'});
        return;
    }

    next();
};