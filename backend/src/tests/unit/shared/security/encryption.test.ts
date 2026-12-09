import {describe, it, expect, beforeEach} from 'vitest';

import {generateEncryptionKey, encrypt, decrypt} from '../../../../shared/security/encryption.js';

// Unit tests for AES-256-GCM encryption and decryption
describe('Encryption service', () => {

    let key: Buffer;

    // Example data and context used only for testing
    const data = Buffer.from('UO123456', 'utf8');
    const aad = Buffer.from('user-001:academicIdentifier', 'utf8');

    // Expected encrypted data format
    const FORMAT_VERSION = 1;
    const VERSION_LENGTH = 1;
    const IV_LENGTH = 12;
    const TAG_LENGTH = 16;
    const HEADER_LENGTH = VERSION_LENGTH + IV_LENGTH + TAG_LENGTH;

    // Generates an independent encryption key before each test
    beforeEach(() => {
        key = generateEncryptionKey();
    });

    describe('Key generation', () => {

        it('should generate a 256-bit encryption key', () => {
            expect(key.length).toBe(32);
        });

        it('should generate different encryption keys', () => {
            const secondKey = generateEncryptionKey();
            const thirdKey = generateEncryptionKey();

            expect(key.equals(secondKey)).toBe(false);
            expect(key.equals(thirdKey)).toBe(false);
            expect(secondKey.equals(thirdKey)).toBe(false);
        });
    });

    describe('Encryption and data format', () => {

        // Checks the ciphertext instead of the entire encrypted output
        it('should not expose the original data in the encrypted output', () => {
            const encrypted = encrypt(data, key, aad);
            const ciphertext = encrypted.subarray(HEADER_LENGTH);

            expect(ciphertext.length).toBe(data.length);
            expect(ciphertext.equals(data)).toBe(false);
            expect(encrypted.includes(data)).toBe(false);
        });

        it('should generate different IVs for the same data', () => {
            const firstEncrypted = encrypt(data, key, aad);
            const secondEncrypted = encrypt(data, key, aad);

            const firstIv = firstEncrypted.subarray(VERSION_LENGTH, VERSION_LENGTH + IV_LENGTH);
            const secondIv = secondEncrypted.subarray(VERSION_LENGTH, VERSION_LENGTH + IV_LENGTH);

            expect(firstIv.length).toBe(IV_LENGTH);
            expect(secondIv.length).toBe(IV_LENGTH);
            expect(firstIv.equals(secondIv)).toBe(false);
        });

        it('should produce different ciphertexts for the same data', () => {
            const firstEncrypted = encrypt(data, key, aad);
            const secondEncrypted = encrypt(data, key, aad);

            const firstCiphertext = firstEncrypted.subarray(HEADER_LENGTH);
            const secondCiphertext = secondEncrypted.subarray(HEADER_LENGTH);

            expect(firstCiphertext.length).toBe(data.length);
            expect(secondCiphertext.length).toBe(data.length);
            expect(firstCiphertext.equals(secondCiphertext)).toBe(false);
        });

        // Checks the version and length of each encrypted data component
        it('should produce encrypted data with the expected format', () => {
            const encrypted = encrypt(data, key, aad);

            const version = encrypted.readUInt8(0);
            const iv = encrypted.subarray(VERSION_LENGTH, VERSION_LENGTH + IV_LENGTH);
            const authTag = encrypted.subarray(VERSION_LENGTH + IV_LENGTH, HEADER_LENGTH);
            const ciphertext = encrypted.subarray(HEADER_LENGTH);

            expect(version).toBe(FORMAT_VERSION);
            expect(iv.length).toBe(IV_LENGTH);
            expect(authTag.length).toBe(TAG_LENGTH);
            expect(ciphertext.length).toBe(data.length);
            expect(encrypted.length).toBe(HEADER_LENGTH + data.length);
        });
    });

    describe('Encryption and decryption', () => {

        it('should decrypt data using the correct key and AAD', () => {
            const encrypted = encrypt(data, key, aad);
            const decrypted = decrypt(encrypted, key, aad);

            expect(decrypted.equals(data)).toBe(true);
        });

        it('should encrypt and decrypt empty data', () => {
            const emptyData = Buffer.alloc(0);

            const encrypted = encrypt(emptyData, key, aad);
            const decrypted = decrypt(encrypted, key, aad);

            expect(encrypted.length).toBe(HEADER_LENGTH);
            expect(decrypted.length).toBe(0);
            expect(decrypted.equals(emptyData)).toBe(true);
        });
    });

    describe('Key and context validation', () => {

        it('should reject decryption with an incorrect key', () => {
            const wrongKey = generateEncryptionKey();
            const encrypted = encrypt(data, key, aad);

            expect(() => decrypt(encrypted, wrongKey, aad)).toThrow();
        });

        // Simulates moving encrypted data to another user or field
        it.each([
            {context: 'user', value: 'user-002:academicIdentifier'},
            {context: 'field', value: 'user-001:email'}
        ])('should reject decryption with a different $context context', ({value}) => {
            const encrypted = encrypt(data, key, aad);
            const wrongAad = Buffer.from(value, 'utf8');

            expect(() => decrypt(encrypted, key, wrongAad)).toThrow();
        });

        it('should reject encryption with an invalid key length', () => {
            const invalidKey = Buffer.alloc(16);

            expect(() => encrypt(data, invalidKey, aad))
                .toThrow('Invalid cryptographic key length');
        });

        it('should reject decryption with an invalid key length', () => {
            const encrypted = encrypt(data, key, aad);
            const invalidKey = Buffer.alloc(16);

            expect(() => decrypt(encrypted, invalidKey, aad))
                .toThrow('Invalid cryptographic key length');
        });
    });

    describe('Data integrity', () => {

        // Simulates unauthorized modification of encrypted data components
        it.each([
            {component: 'ciphertext', index: HEADER_LENGTH},
            {component: 'IV', index: VERSION_LENGTH},
            {component: 'authentication tag', index: VERSION_LENGTH + IV_LENGTH}
        ])('should reject a tampered $component', ({index}) => {
            const encrypted = encrypt(data, key, aad);
            const tampered = Buffer.from(encrypted);

            tampered.writeUInt8(tampered.readUInt8(index) ^ 1, index);

            expect(() => decrypt(tampered, key, aad)).toThrow();
        });

        it('should reject an unsupported encryption format version', () => {
            const encrypted = encrypt(data, key, aad);
            const tampered = Buffer.from(encrypted);

            tampered.writeUInt8(255, 0);

            expect(() => decrypt(tampered, key, aad))
                .toThrow('Unsupported encryption format version');
        });

        // Simulates the loss of part of the ciphertext
        it('should reject truncated ciphertext', () => {
            const encrypted = encrypt(data, key, aad);
            const truncated = encrypted.subarray(0, encrypted.length - 1);

            expect(() => decrypt(truncated, key, aad)).toThrow();
        });

        it('should reject invalid encrypted data', () => {
            const invalidData = Buffer.from('invalid', 'utf8');

            expect(() => decrypt(invalidData, key, aad))
                .toThrow('Invalid encrypted data');
        });
    });
});