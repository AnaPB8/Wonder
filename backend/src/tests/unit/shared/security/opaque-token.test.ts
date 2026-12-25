import {describe, it, expect} from 'vitest';

import {
    generateOpaqueToken,
    hashOpaqueToken,
    InvalidOpaqueTokenError
} from '../../../../shared/security/opaque-token.js';

// Unit tests for opaque token generation and validation
describe('Opaque tokens', () => {

    // Fixed example token used only for testing
    const exampleToken = Buffer.alloc(32).toString('base64url');

    describe('Token generation', () => {

        it('should generate a canonical 256-bit Base64url token without padding', () => {
            const {token} = generateOpaqueToken();

            expect(token).toHaveLength(43);
            expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
            expect(Buffer.from(token, 'base64url')).toHaveLength(32);
            expect(Buffer.from(token, 'base64url').toString('base64url')).toBe(token);
        });

        it('should generate a 256-bit hash corresponding to the token', () => {
            const {token, tokenHash} = generateOpaqueToken();

            expect(tokenHash).toHaveLength(32);
            expect(hashOpaqueToken(token)).toEqual(tokenHash);
        });

        it('should generate different tokens and hashes', () => {
            const first = generateOpaqueToken();
            const second = generateOpaqueToken();

            expect(first.token).not.toBe(second.token);
            expect(first.tokenHash).not.toEqual(second.tokenHash);
        });
    });

    describe('Token hashing', () => {

        // Known SHA-256 digest of 32 zero bytes
        it('should calculate the correct SHA-256 digest', () => {
            const hash = hashOpaqueToken(exampleToken);

            expect(hash.toString('hex'))
                .toBe('66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925');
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
            expect(() => hashOpaqueToken(token))
                .toThrow(InvalidOpaqueTokenError);
        });

        it('should reject a non-canonical Base64url token', () => {
            const invalidToken = `${exampleToken.slice(0, -1)}B`;

            // Both strings decode to the same bytes
            expect(Buffer.from(invalidToken, 'base64url'))
                .toEqual(Buffer.from(exampleToken, 'base64url'));

            expect(() => hashOpaqueToken(invalidToken))
                .toThrow(InvalidOpaqueTokenError);
        });
    });
});