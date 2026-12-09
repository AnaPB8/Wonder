import {describe, it, expect, beforeEach} from 'vitest';

import {
    EnvelopeEncryption,
    type EncryptedField
} from '../../../../shared/security/envelope-encryption.js';

import {
    LocalKeyProvider
} from '../../../../shared/security/providers/local-key.provider.js';

import {
    generateEncryptionKey,
    decrypt
} from '../../../../shared/security/encryption.js';

// Tests for envelope encryption operations
describe('EnvelopeEncryption', () => {

    let provider: LocalKeyProvider;
    let envelopeEncryption: EnvelopeEncryption;

    const firstUserId = 'user-001';
    const secondUserId = 'user-002';

    const emailField = 'email';
    const academicIdentifierField = 'academicIdentifier';

    const email = Buffer.from('student@example.com', 'utf8');

    const academicIdentifier = Buffer.from(
        'UO123456',
        'utf8'
    );

    beforeEach(() => {
        provider = new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-1',
            encryptionKeys: new Map([
                ['kek-1', generateEncryptionKey()]
            ]),
            hmacKeys: new Map([
                ['hmac-1', generateEncryptionKey()]
            ])
        });

        envelopeEncryption = new EnvelopeEncryption(provider);
    });

    // User key generation

    it('should generate a wrapped 256-bit DEK', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const keyContext = Buffer.from(
            JSON.stringify(['wonder:user-key:v1', firstUserId]),
            'utf8'
        );

        const dataKey = await provider.unwrapKey(
            wrappedKey,
            keyContext
        );

        expect(wrappedKey.keyId).toBe('kek-1');
        expect(dataKey.length).toBe(32);
    });

    it('should generate independent DEKs for different users', async () => {
        const firstWrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const secondWrappedKey = await envelopeEncryption.createUserKey(
            secondUserId
        );

        const firstContext = Buffer.from(
            JSON.stringify(['wonder:user-key:v1', firstUserId]),
            'utf8'
        );

        const secondContext = Buffer.from(
            JSON.stringify(['wonder:user-key:v1', secondUserId]),
            'utf8'
        );

        const firstDataKey = await provider.unwrapKey(
            firstWrappedKey,
            firstContext
        );

        const secondDataKey = await provider.unwrapKey(
            secondWrappedKey,
            secondContext
        );

        expect(firstDataKey.length).toBe(32);
        expect(secondDataKey.length).toBe(32);
        expect(firstDataKey.equals(secondDataKey)).toBe(false);
    });

    it('should reject creating a DEK for an empty user identifier', async () => {
        await expect(
            envelopeEncryption.createUserKey('')
        ).rejects.toThrow('Invalid encryption context');
    });

    it('should reject creating a DEK for a whitespace-only user identifier', async () => {
        await expect(
            envelopeEncryption.createUserKey('   ')
        ).rejects.toThrow('Invalid encryption context');
    });

    // Field encryption and decryption

    it('should encrypt a field using the user DEK and field context', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const encryptedEmail = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            email,
            wrappedKey
        );

        const keyContext = Buffer.from(
            JSON.stringify(['wonder:user-key:v1', firstUserId]),
            'utf8'
        );

        const fieldContext = Buffer.from(
            JSON.stringify([
                'wonder:user-field:v1',
                firstUserId,
                emailField
            ]),
            'utf8'
        );

        const dataKey = await provider.unwrapKey(
            wrappedKey,
            keyContext
        );

        // Independently verifies the encrypted field
        const decryptedEmail = decrypt(
            encryptedEmail,
            dataKey,
            fieldContext
        );

        expect(decryptedEmail.equals(email)).toBe(true);
    });

    it('should recover the original encrypted field', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const encryptedEmail = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            email,
            wrappedKey
        );

        const decryptedEmail = await envelopeEncryption.decryptField(
            firstUserId,
            emailField,
            encryptedEmail,
            wrappedKey
        );

        expect(decryptedEmail.equals(email)).toBe(true);
    });

    it('should encrypt and recover multiple fields using the same DEK', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const encryptedEmail = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            email,
            wrappedKey
        );

        const encryptedIdentifier = await envelopeEncryption.encryptField(
            firstUserId,
            academicIdentifierField,
            academicIdentifier,
            wrappedKey
        );

        const decryptedEmail = await envelopeEncryption.decryptField(
            firstUserId,
            emailField,
            encryptedEmail,
            wrappedKey
        );

        const decryptedIdentifier = await envelopeEncryption.decryptField(
            firstUserId,
            academicIdentifierField,
            encryptedIdentifier,
            wrappedKey
        );

        expect(decryptedEmail.equals(email)).toBe(true);

        expect(
            decryptedIdentifier.equals(academicIdentifier)
        ).toBe(true);
    });

    // User and field isolation

    it('should reject encryption using another user wrapped DEK', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        await expect(
            envelopeEncryption.encryptField(
                secondUserId,
                emailField,
                email,
                wrappedKey
            )
        ).rejects.toThrow();
    });

    it('should reject decryption using another user wrapped DEK', async () => {
        const firstWrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const secondWrappedKey = await envelopeEncryption.createUserKey(
            secondUserId
        );

        const encryptedEmail = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            email,
            firstWrappedKey
        );

        await expect(
            envelopeEncryption.decryptField(
                firstUserId,
                emailField,
                encryptedEmail,
                secondWrappedKey
            )
        ).rejects.toThrow();
    });

    it('should reject moving encrypted data to another user', async () => {
        const firstWrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const secondWrappedKey = await envelopeEncryption.createUserKey(
            secondUserId
        );

        const encryptedEmail = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            email,
            firstWrappedKey
        );

        await expect(
            envelopeEncryption.decryptField(
                secondUserId,
                emailField,
                encryptedEmail,
                secondWrappedKey
            )
        ).rejects.toThrow();
    });

    it('should reject moving encrypted data to another field', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const encryptedEmail = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            email,
            wrappedKey
        );

        await expect(
            envelopeEncryption.decryptField(
                firstUserId,
                academicIdentifierField,
                encryptedEmail,
                wrappedKey
            )
        ).rejects.toThrow();
    });

    // Context validation

    it('should reject encryption with an empty field name', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        await expect(
            envelopeEncryption.encryptField(
                firstUserId,
                '' as EncryptedField,
                email,
                wrappedKey
            )
        ).rejects.toThrow('Invalid encryption context');
    });

    it('should reject decryption with a whitespace-only field name', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const encryptedEmail = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            email,
            wrappedKey
        );

        await expect(
            envelopeEncryption.decryptField(
                firstUserId,
                '   ' as EncryptedField,
                encryptedEmail,
                wrappedKey
            )
        ).rejects.toThrow('Invalid encryption context');
    });

    it('should reject an unsupported encrypted field', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        await expect(
            envelopeEncryption.encryptField(
                firstUserId,
                'emial' as EncryptedField,
                email,
                wrappedKey
            )
        ).rejects.toThrow('Unsupported encrypted field');
    });

    // Data integrity

    it('should reject tampered encrypted field data', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const encryptedEmail = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            email,
            wrappedKey
        );

        const tampered = Buffer.from(encryptedEmail);
        const lastIndex = tampered.length - 1;

        tampered.writeUInt8(
            tampered.readUInt8(lastIndex) ^ 1,
            lastIndex
        );

        await expect(
            envelopeEncryption.decryptField(
                firstUserId,
                emailField,
                tampered,
                wrappedKey
            )
        ).rejects.toThrow();
    });

    it('should encrypt and recover empty field data', async () => {
        const wrappedKey = await envelopeEncryption.createUserKey(
            firstUserId
        );

        const emptyData = Buffer.alloc(0);

        const encryptedData = await envelopeEncryption.encryptField(
            firstUserId,
            emailField,
            emptyData,
            wrappedKey
        );

        const decryptedData = await envelopeEncryption.decryptField(
            firstUserId,
            emailField,
            encryptedData,
            wrappedKey
        );

        expect(decryptedData.length).toBe(0);
        expect(decryptedData.equals(emptyData)).toBe(true);
    });
});