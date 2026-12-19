import {randomBytes, createHash} from 'node:crypto';

// Email verification token configuration
const TOKEN_LENGTH = 32; // 256 bits
const TOKEN_ENCODED_LENGTH = 43; // Base64url without padding
const TOKEN_VALIDITY_MS = 24 * 60 * 60 * 1000; // 24 hours validity

// Represents an invalid email verification token
export class InvalidEmailVerificationTokenError extends Error {

    constructor() {
        super('Invalid email verification token');
        this.name = 'InvalidEmailVerificationTokenError';
    }
}

export interface EmailVerificationTokenData {
    readonly token: string;
    readonly tokenHash: Buffer;
    readonly createdAt: Date;
    readonly expiresAt: Date;
}

// Generates a cryptographically secure email verification token
export function generateEmailVerificationToken(now: Date = new Date()): EmailVerificationTokenData {

    // 32 cryptographically secure random bytes
    const tokenBytes = randomBytes(TOKEN_LENGTH);

    try {
        return {
            token: tokenBytes.toString('base64url'), // URL-safe representation
            tokenHash: hashTokenBytes(tokenBytes),
            createdAt: new Date(now.getTime()), // generation timestamp
            expiresAt: new Date(now.getTime() + TOKEN_VALIDITY_MS) // expiration timestamp
        };
    } finally {
        // Best-effort clearing of the original token buffer
        tokenBytes.fill(0);
    }
}

// Validates and hashes a received email verification token
export function hashEmailVerificationToken(token: string): Buffer {

    if (token.length !== TOKEN_ENCODED_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) {
        throw new InvalidEmailVerificationTokenError();
    }

    const tokenBytes = Buffer.from(token, 'base64url');

    try {
        // Ensures that the token has a canonical Base64url representation
        if (tokenBytes.length !== TOKEN_LENGTH || tokenBytes.toString('base64url') !== token) {
            throw new InvalidEmailVerificationTokenError();
        }

        return hashTokenBytes(tokenBytes);
    } finally {
        tokenBytes.fill(0);
    }
}

// Calculates the SHA-256 digest of a token
function hashTokenBytes(tokenBytes: Buffer): Buffer {
    return createHash('sha256').update(tokenBytes).digest();
}