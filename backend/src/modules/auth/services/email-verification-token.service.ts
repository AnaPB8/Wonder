import {
    generateOpaqueToken,
    hashOpaqueToken,
    InvalidOpaqueTokenError
} from '../../../shared/security/opaque-token.js';

// Email verification token configuration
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

    const {token, tokenHash} = generateOpaqueToken();

    return {
        token,
        tokenHash,
        createdAt: new Date(now.getTime()), // generation timestamp
        expiresAt: new Date(now.getTime() + TOKEN_VALIDITY_MS) // expiration timestamp
    };
}

// Validates and hashes a received email verification token
export function hashEmailVerificationToken(token: string): Buffer {

    try {
        return hashOpaqueToken(token);
    } catch (error) {
        // Preserves the email verification-specific error
        if (error instanceof InvalidOpaqueTokenError) {
            throw new InvalidEmailVerificationTokenError();
        }

        throw error;
    }
}