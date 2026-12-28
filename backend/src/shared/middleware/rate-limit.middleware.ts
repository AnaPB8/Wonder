import {createHash} from 'node:crypto';
import {type Request, type RequestHandler} from 'express';
import {rateLimit} from 'express-rate-limit';

// Defines the configuration of a request rate limiter
interface RateLimitConfig {
    readonly identifier: string;
    readonly windowMs: number;
    readonly limit: number;
    readonly getIdentifier?: (req: Request) => string | undefined;
}

// Creates a rate limiter based on IP addresses or custom identifiers
export function createRateLimiter(config: RateLimitConfig): RequestHandler {

    const options = {
        identifier: config.identifier,
        windowMs: config.windowMs,
        limit: config.limit,
        standardHeaders: 'draft-8' as const,
        legacyHeaders: false,
        statusCode: 429,
        message: {code: 'TOO_MANY_REQUESTS'}
    };

    const getIdentifier = config.getIdentifier;

    // Uses the default IP-based rate limiter
    if (!getIdentifier) {
        return rateLimit(options);
    }

    return rateLimit({
        ...options,

        // Skips identifier-based limiting when no valid identifier is available
        skip: req => getIdentifier(req) === undefined,

        keyGenerator: req => {

            const identifier = getIdentifier(req);

            if (identifier === undefined) {
                throw new Error('Missing rate limit identifier');
            }

            // Avoids storing raw identifiers in the rate limiter
            return createHash('sha256').update(identifier).digest('hex');
        }
    });
}