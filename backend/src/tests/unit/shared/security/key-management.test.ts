import {describe, it, expect} from 'vitest';

import {
    validateKey, decodeKey
} from '../../../../shared/security/key-management.js';

import {
    generateEncryptionKey
} from '../../../../shared/security/encryption.js';

// Unit tests for cryptographic key validation and decoding
describe('Key management', () => {

    it('should accept a 256-bit cryptographic key', () => {
        const key = generateEncryptionKey();

        expect(() => validateKey(key)).not.toThrow();
    });

    it('should reject a key shorter than 256 bits', () => {
        const key = Buffer.alloc(16);

        expect(() => validateKey(key))
            .toThrow('Invalid cryptographic key length');
    });

    it('should reject a key longer than 256 bits', () => {
        const key = Buffer.alloc(64);

        expect(() => validateKey(key))
            .toThrow('Invalid cryptographic key length');
    });

    it('should reject an empty key', () => {
        const key = Buffer.alloc(0);

        expect(() => validateKey(key))
            .toThrow('Invalid cryptographic key length');
    });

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

    it('should reject a Base64 key without the required padding', () => {
        const key = generateEncryptionKey();
        const encodedKey = key.toString('base64');

        // Regexp to remove the = characters at the end of the Base64 string
        const invalidKey = encodedKey.replace(/=+$/, '');

        expect(() => decodeKey(invalidKey))
            .toThrow('Invalid Base64 key encoding');
    });

    it('should reject a Base64 key containing whitespace', () => {
        const key = generateEncryptionKey();
        const encodedKey = key.toString('base64');

        const invalidKey = ' ' + encodedKey;

        expect(() => decodeKey(invalidKey))
            .toThrow('Invalid Base64 key encoding');
    });

    it('should reject a Base64 key containing invalid characters', () => {
        const key = generateEncryptionKey();
        const encodedKey = key.toString('base64');

        const invalidKey = encodedKey + '!';

        expect(() => decodeKey(invalidKey))
            .toThrow('Invalid Base64 key encoding');
    });
});