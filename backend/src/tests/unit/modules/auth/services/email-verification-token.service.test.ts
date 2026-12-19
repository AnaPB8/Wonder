import {describe, it, expect} from 'vitest';

import {
    generateEmailVerificationToken,
    hashEmailVerificationToken,
    InvalidEmailVerificationTokenError
} from '../../../../../modules/auth/services/email-verification-token.service.js';

// Unit tests for email verification token generation and hashing
describe('Email verification token service', () => {

    // Fixed example token used only for testing
    const exampleToken = Buffer.alloc(32).toString('base64url');

    describe('Token generation', () => {

        it('should generate a 256-bit token', () => {
            const {token} = generateEmailVerificationToken();

            expect(Buffer.from(token, 'base64url')).toHaveLength(32);
        });

        it('should generate a canonical Base64url token without padding', () => {
            const {token} = generateEmailVerificationToken();

            expect(token).toHaveLength(43);
            expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
            expect(Buffer.from(token, 'base64url').toString('base64url')).toBe(token);
        });

        it('should generate different tokens and hashes', () => {
            const first = generateEmailVerificationToken();
            const second = generateEmailVerificationToken();

            expect(first.token).not.toBe(second.token);
            expect(first.tokenHash).not.toEqual(second.tokenHash);
        });

        it('should generate a 256-bit token hash', () => {
            const {tokenHash} = generateEmailVerificationToken();

            expect(tokenHash).toHaveLength(32);
        });

        it('should generate a hash corresponding to the original token', () => {
            const {token, tokenHash} = generateEmailVerificationToken();

            expect(hashEmailVerificationToken(token)).toEqual(tokenHash);
        });

        it('should set the token expiration to 24 hours after creation', () => {
            const now = new Date('2026-12-16T12:00:00.000Z');
            const result = generateEmailVerificationToken(now);

            expect(result.createdAt).toEqual(now);
            expect(result.expiresAt).toEqual(new Date('2026-12-17T12:00:00.000Z'));
        });
    });

    describe('Token hashing', () => {

        // Known SHA-256 digest of 32 zero bytes
        it('should calculate the correct SHA-256 digest', () => {
            const hash = hashEmailVerificationToken(exampleToken);

            expect(hash.toString('hex'))
                .toBe('66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925');
        });

        it('should generate the same hash for the same token', () => {
            expect(hashEmailVerificationToken(exampleToken))
                .toEqual(hashEmailVerificationToken(exampleToken));
        });
    });

    describe('Token validation', () => {

        const invalidTokens = [
            {description: 'empty', token: ''},
            {description: 'too short', token: exampleToken.slice(1)},
            {description: 'too long', token: `${exampleToken}A`},
            {description: 'padded', token: `${exampleToken}=`},
            {description: 'with invalid characters', token: `${exampleToken.slice(0, -1)}+`},
            {description: 'with whitespace', token: ` ${exampleToken.slice(1)}`}
        ];

        it.each(invalidTokens)('should reject a token that is $description', ({token}) => {
            expect(() => hashEmailVerificationToken(token))
                .toThrow(new InvalidEmailVerificationTokenError());
        });

        it('should reject a non-canonical Base64url token', () => {
            const invalidToken = `${exampleToken.slice(0, -1)}B`;

            // Both strings decode to the same bytes
            expect(Buffer.from(invalidToken, 'base64url'))
                .toEqual(Buffer.from(exampleToken, 'base64url'));

            expect(() => hashEmailVerificationToken(invalidToken))
                .toThrow(new InvalidEmailVerificationTokenError());
        });
    });
});