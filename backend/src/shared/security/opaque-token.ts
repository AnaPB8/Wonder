import {randomBytes, createHash} from 'node:crypto';

// Opaque token configuration
const TOKEN_LENGTH = 32; // 256 bits
const TOKEN_ENCODED_LENGTH = 43; // Base64url without padding

export interface OpaqueTokenData {
    readonly token: string;
    readonly tokenHash: Buffer;
}

export class InvalidOpaqueTokenError extends Error {

    constructor() {
        super('Invalid opaque token');
        this.name = 'InvalidOpaqueTokenError';
    }
}

// Generates a cryptographically secure opaque token
export function generateOpaqueToken(): OpaqueTokenData {

    const tokenBytes = randomBytes(TOKEN_LENGTH);

    try {
        return {
            token: tokenBytes.toString('base64url'),
            tokenHash: hashTokenBytes(tokenBytes)
        };
    } finally {
        // Best-effort clearing of the original token buffer
        tokenBytes.fill(0);
    }
}

// Validates and hashes a received opaque token
export function hashOpaqueToken(token: string): Buffer {

    if (token.length !== TOKEN_ENCODED_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) {
        throw new InvalidOpaqueTokenError();
    }

    const tokenBytes = Buffer.from(token, 'base64url');

    try {
        // Ensures that the token has a canonical Base64url representation
        if (tokenBytes.length !== TOKEN_LENGTH || tokenBytes.toString('base64url') !== token) {
            throw new InvalidOpaqueTokenError();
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