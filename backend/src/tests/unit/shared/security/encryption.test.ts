import { describe, it, expect } from 'vitest';
import {
    generateEncryptionKey,
    encrypt,
    decrypt
} from '../../../../shared/security/encryption.js';

// Unit tests for AES-256-GCM encryption and decryption
describe('Encryption service', () => {

    // Example data and context used only for testing
    const data = Buffer.from('UO123456', 'utf8');
    const aad = Buffer.from('user-001:academicIdentifier', 'utf8');

    // Expected encrypted data format
    const FORMAT_VERSION = 1;
    const VERSION_LENGTH = 1;
    const IV_LENGTH = 12;
    const TAG_LENGTH = 16;
    const HEADER_LENGTH = VERSION_LENGTH + IV_LENGTH + TAG_LENGTH;

    it('should generate a 256-bit encryption key', () => {
        const key = generateEncryptionKey();

        expect(key.length).toBe(32);
    });

    it('should generate different encryption keys', () => {
        const firstKey = generateEncryptionKey();
        const secondKey = generateEncryptionKey();
        const thirdKey = generateEncryptionKey();

        expect(firstKey.equals(secondKey)).toBe(false);
        expect(firstKey.equals(thirdKey)).toBe(false);
        expect(secondKey.equals(thirdKey)).toBe(false);
    });

    // Checks the ciphertext instead of the entire encrypted output
    it('should not expose the original data in the encrypted output', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const ciphertext = encrypted.subarray(HEADER_LENGTH);

        expect(ciphertext.length).toBe(data.length);
        expect(ciphertext.equals(data)).toBe(false);
        expect(encrypted.includes(data)).toBe(false);
    });

    // Checks that a different IV is generated for each encryption
    it('should generate different IVs for the same data', () => {
        const key = generateEncryptionKey();

        const firstEncrypted = encrypt(data, key, aad);
        const secondEncrypted = encrypt(data, key, aad);

        const firstIv = firstEncrypted.subarray(
            VERSION_LENGTH,
            VERSION_LENGTH + IV_LENGTH
        );

        const secondIv = secondEncrypted.subarray(
            VERSION_LENGTH,
            VERSION_LENGTH + IV_LENGTH
        );

        expect(firstIv.length).toBe(IV_LENGTH);
        expect(secondIv.length).toBe(IV_LENGTH);
        expect(firstIv.equals(secondIv)).toBe(false);
    });

    it('should produce different ciphertexts for the same data', () => {
        const key = generateEncryptionKey();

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
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const version = encrypted.readUInt8(0);

        const iv = encrypted.subarray(
            VERSION_LENGTH,
            VERSION_LENGTH + IV_LENGTH
        );

        const authTag = encrypted.subarray(
            VERSION_LENGTH + IV_LENGTH,
            HEADER_LENGTH
        );

        const ciphertext = encrypted.subarray(HEADER_LENGTH);

        expect(version).toBe(FORMAT_VERSION);
        expect(iv.length).toBe(IV_LENGTH);
        expect(authTag.length).toBe(TAG_LENGTH);
        expect(ciphertext.length).toBe(data.length);
        expect(encrypted.length).toBe(HEADER_LENGTH + data.length);
    });

    it('should decrypt data using the correct key and AAD', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const decrypted = decrypt(encrypted, key, aad);

        expect(decrypted.equals(data)).toBe(true);
    });

    it('should reject decryption with an incorrect key', () => {
        const key = generateEncryptionKey();
        const wrongKey = generateEncryptionKey();

        const encrypted = encrypt(data, key, aad);

        expect(() => decrypt(encrypted, wrongKey, aad)).toThrow();
    });

    // Simulates moving encrypted data to another user
    it('should reject decryption with a different user context', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const wrongAad = Buffer.from(
            'user-002:academicIdentifier',
            'utf8'
        );

        expect(() => decrypt(encrypted, key, wrongAad)).toThrow();
    });

    // Simulates moving encrypted data to another field of the same user
    it('should reject decryption with a different field context', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const wrongAad = Buffer.from('user-001:email', 'utf8');

        expect(() => decrypt(encrypted, key, wrongAad)).toThrow();
    });

    // Simulates unauthorized modification of the ciphertext
    it('should reject tampered ciphertext', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const tampered = Buffer.from(encrypted);
        const lastIndex = tampered.length - 1;

        tampered.writeUInt8(
            tampered.readUInt8(lastIndex) ^ 1,
            lastIndex
        );

        expect(() => decrypt(tampered, key, aad)).toThrow();
    });

    // Simulates unauthorized modification of the IV
    it('should reject a tampered IV', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const tampered = Buffer.from(encrypted);
        const ivIndex = VERSION_LENGTH;

        tampered.writeUInt8(
            tampered.readUInt8(ivIndex) ^ 1,
            ivIndex
        );

        expect(() => decrypt(tampered, key, aad)).toThrow();
    });

    // Simulates unauthorized modification of the authentication tag
    it('should reject a tampered authentication tag', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const tampered = Buffer.from(encrypted);
        const tagIndex = VERSION_LENGTH + IV_LENGTH;

        tampered.writeUInt8(
            tampered.readUInt8(tagIndex) ^ 1,
            tagIndex
        );

        expect(() => decrypt(tampered, key, aad)).toThrow();
    });

    it('should reject an unsupported encryption format version', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const tampered = Buffer.from(encrypted);

        tampered.writeUInt8(255, 0);

        expect(() => decrypt(tampered, key, aad))
            .toThrow('Unsupported encryption format version');
    });

    // Simulates the loss of part of the ciphertext
    it('should reject truncated ciphertext', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const truncated = encrypted.subarray(
            0,
            encrypted.length - 1
        );

        expect(() => decrypt(truncated, key, aad)).toThrow();
    });

    it('should reject invalid encrypted data', () => {
        const key = generateEncryptionKey();
        const invalidData = Buffer.from('invalid', 'utf8');

        expect(() => decrypt(invalidData, key, aad))
            .toThrow('Invalid encrypted data');
    });

    it('should reject encryption with an invalid key length', () => {
        const invalidKey = Buffer.alloc(16);

        expect(() => encrypt(data, invalidKey, aad))
            .toThrow('Invalid cryptographic key length');
    });

    it('should reject decryption with an invalid key length', () => {
        const key = generateEncryptionKey();
        const encrypted = encrypt(data, key, aad);

        const invalidKey = Buffer.alloc(16);

        expect(() => decrypt(encrypted, invalidKey, aad))
            .toThrow('Invalid cryptographic key length');
    });

    // Checks that empty data can be encrypted and recovered
    it('should encrypt and decrypt empty data', () => {
        const key = generateEncryptionKey();
        const emptyData = Buffer.alloc(0);

        const encrypted = encrypt(emptyData, key, aad);
        const decrypted = decrypt(encrypted, key, aad);

        expect(encrypted.length).toBe(HEADER_LENGTH);
        expect(decrypted.length).toBe(0);
        expect(decrypted.equals(emptyData)).toBe(true);
    });
});