import {type RequestHandler} from 'express';

// HTTP methods that must not perform state-changing operations
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Rejects state-changing requests from unexpected origins
export function createOriginGuard(applicationUrl: string): RequestHandler {

    const url = new URL(applicationUrl);

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error('Invalid application URL');
    }

    const expectedOrigin = url.origin;

    return (req, res, next) => {

        if (SAFE_METHODS.has(req.method)) {
            next();
            return;
        }

        // Requires an explicit and trusted origin for state-changing requests
        if (req.get('Origin') !== expectedOrigin) {
            res.status(403).json({code: 'INVALID_ORIGIN'});
            return;
        }

        next();
    };
}