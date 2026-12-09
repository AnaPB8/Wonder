import {describe, it, expect} from 'vitest';

import {validateKey, decodeKey} from '../../../../shared/security/key-management.js';
import {generateEncryptionKey} from '../../../../shared/security/encryption.js';

// Unit tests for cryptographic key validation and decoding
describe('Key management', () => {

    describe('Key validation', () => {

        it('should accept a 256-bit cryptographic key', () => {
            const key = generateEncryptionKey();

            expect(() => validateKey(key)).not.toThrow();
        });

        it.each([0, 16, 31, 33, 64])('should reject a cryptographic key of %i bytes',
            (length) => {const key = Buffer.alloc(length);

            expect(() => validateKey(key))
                .toThrow('Invalid cryptographic key length');
        });
    });

    describe('Base64 key decoding', () => {

        it('should decode a valid Base64 key', () => {
            const originalKey = generateEncryptionKey();
            const encodedKey = originalKey.toString('base64');

            const decodedKey = decodeKey(encodedKey);

            expect(decodedKey.length).toBe(32);
            expect(decodedKey.equals(originalKey)).toBe(true);
        });

        it('should reject a Base64 key with an invalid decoded length', () => {
            const encodedKey = Buffer.alloc(16).toString('base64');

            expect(() => decodeKey(encodedKey))
                .toThrow('Invalid cryptographic key length');
        });

        it.each([
            {
                description: 'without the required padding',
                transform: (key: string) => key.replace(/=+$/, '')
            },
            {
                description: 'containing whitespace',
                transform: (key: string) => ' ' + key
            },
            {
                description: 'containing invalid characters',
                transform: (key: string) => key + '!'
            }
        ])('should reject a Base64 key $description', ({transform}) => {
            const key = generateEncryptionKey();
            const encodedKey = key.toString('base64');

            const invalidKey = transform(encodedKey);

            expect(() => decodeKey(invalidKey))
                .toThrow('Invalid Base64 key encoding');
        });
    });
});