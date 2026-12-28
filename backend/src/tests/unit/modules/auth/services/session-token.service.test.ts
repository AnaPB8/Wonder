import {describe, it, expect} from 'vitest';

import {
    generateSessionToken,
    hashSessionToken,
    SESSION_IDLE_TIMEOUT_MS
} from '../../../../../modules/auth/services/session-token.service.js';
import {InvalidOpaqueTokenError} from '../../../../../shared/security/opaque-token.js';

// Unit tests for session token generation and expiration configuration
describe('Session token service', () => {

    it('should generate a valid session token and its corresponding hash', () => {
        const {token, tokenHash} = generateSessionToken();

        expect(token).toHaveLength(43);
        expect(tokenHash).toHaveLength(32);
        expect(hashSessionToken(token)).toEqual(tokenHash);
    });

    it('should initialize session timestamps and set an eight-hour expiration', () => {
        const now = new Date('2026-12-25T12:00:00.000Z');
        const result = generateSessionToken(now);

        expect(result.createdAt).toEqual(now);
        expect(result.lastActivityAt).toEqual(now);
        expect(result.expiresAt).toEqual(new Date('2026-12-25T20:00:00.000Z'));

        // Timestamps must not share mutable Date objects
        expect(result.createdAt).not.toBe(now);
        expect(result.lastActivityAt).not.toBe(now);
        expect(result.createdAt).not.toBe(result.lastActivityAt);
    });

    it('should configure a thirty-minute inactivity timeout', () => {
        expect(SESSION_IDLE_TIMEOUT_MS).toBe(30 * 60 * 1000);
    });

    it('should reject an invalid session token', () => {
        expect(() => hashSessionToken('invalid'))
            .toThrow(InvalidOpaqueTokenError);
    });
});