import {
    generateOpaqueToken,
    hashOpaqueToken
} from '../../../shared/security/opaque-token.js';

// Session expiration configuration
const SESSION_VALIDITY_MS = 8 * 60 * 60 * 1000; // 8 hours
export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

export interface SessionTokenData {
    readonly token: string;
    readonly tokenHash: Buffer;
    readonly createdAt: Date;
    readonly lastActivityAt: Date;
    readonly expiresAt: Date;
}

// Generates a session token and its expiration timestamps
export function generateSessionToken(now: Date = new Date()): SessionTokenData {

    const {token, tokenHash} = generateOpaqueToken();

    return {
        token,
        tokenHash,
        createdAt: new Date(now.getTime()),
        lastActivityAt: new Date(now.getTime()),
        expiresAt: new Date(now.getTime() + SESSION_VALIDITY_MS)
    };
}

// Validates and hashes a received session token
export function hashSessionToken(token: string): Buffer {
    return hashOpaqueToken(token);
}