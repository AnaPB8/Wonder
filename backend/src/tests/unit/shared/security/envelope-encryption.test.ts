import {describe, it, expect, beforeEach, vi} from 'vitest';

import {type EncryptionKeyProvider, type WrappedKey} from '../../../../shared/security/key-management.js';
import {EnvelopeEncryption, type EncryptedField} from '../../../../shared/security/envelope-encryption.js';
import {LocalKeyProvider} from '../../../../shared/security/providers/local-key.provider.js';
import {generateEncryptionKey, encrypt, decrypt} from '../../../../shared/security/encryption.js';

// Tests for envelope encryption operations
describe('EnvelopeEncryption', () => {

    let provider: LocalKeyProvider;
    let envelopeEncryption: EnvelopeEncryption;

    const firstUserId = 'user-001';
    const secondUserId = 'user-002';

    const emailField = 'email';
    const academicIdentifierField = 'academicIdentifier';

    const email = Buffer.from('student@example.com', 'utf8');
    const academicIdentifier = Buffer.from('UO123456', 'utf8');

    // Creates the expected authenticated context for a user DEK
    function createExpectedKeyContext(userId: string): Buffer {
        return Buffer.from(JSON.stringify(['wonder:user-key:v1', userId]), 'utf8');
    }

    // Creates the expected authenticated context for an encrypted field
    function createExpectedFieldContext(userId: string, field: EncryptedField): Buffer {
        return Buffer.from(JSON.stringify(['wonder:user-field:v1', userId, field]), 'utf8');
    }

    beforeEach(() => {
        provider = new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-1',
            activeHmacKeyId: 'hmac-1',
            encryptionKeys: new Map([['kek-1', generateEncryptionKey()]]),
            hmacKeys: new Map([['hmac-1', generateEncryptionKey()]])
        });

        envelopeEncryption = new EnvelopeEncryption(provider);
    });

    describe('User key generation', () => {

        it('should generate a wrapped 256-bit DEK', async () => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);
            const keyContext = createExpectedKeyContext(firstUserId);

            const dataKey = await provider.unwrapKey(wrappedKey, keyContext);

            expect(wrappedKey.keyId).toBe('kek-1');
            expect(dataKey.length).toBe(32);
        });

        it('should generate independent DEKs for different users', async () => {
            const firstWrappedKey = await envelopeEncryption.createUserKey(firstUserId);
            const secondWrappedKey = await envelopeEncryption.createUserKey(secondUserId);

            const firstContext = createExpectedKeyContext(firstUserId);
            const secondContext = createExpectedKeyContext(secondUserId);

            const firstDataKey = await provider.unwrapKey(firstWrappedKey, firstContext);
            const secondDataKey = await provider.unwrapKey(secondWrappedKey, secondContext);

            expect(firstDataKey.length).toBe(32);
            expect(secondDataKey.length).toBe(32);
            expect(firstDataKey.equals(secondDataKey)).toBe(false);
        });

        it.each([
            {description: 'empty', value: ''},
            {description: 'whitespace-only', value: '   '}
        ])('should reject creating a DEK for a user identifier that is $description', async ({value}) => {
            await expect(envelopeEncryption.createUserKey(value))
                .rejects.toThrow('Invalid encryption context');
        });
    });

    describe('Field encryption and decryption', () => {

        it('should encrypt a field using the user DEK and field context', async () => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);

            const encryptedEmail = await envelopeEncryption.encryptField(
                firstUserId, emailField, email, wrappedKey
            );

            const keyContext = createExpectedKeyContext(firstUserId);
            const fieldContext = createExpectedFieldContext(firstUserId, emailField);

            const dataKey = await provider.unwrapKey(wrappedKey, keyContext);

            // Independently verifies the encrypted field
            const decryptedEmail = decrypt(encryptedEmail, dataKey, fieldContext);

            expect(decryptedEmail.equals(email)).toBe(true);
        });

        it('should recover the original encrypted field', async () => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);

            const encryptedEmail = await envelopeEncryption.encryptField(
                firstUserId, emailField, email, wrappedKey
            );

            const decryptedEmail = await envelopeEncryption.decryptField(
                firstUserId, emailField, encryptedEmail, wrappedKey
            );

            expect(decryptedEmail.equals(email)).toBe(true);
        });

        it('should encrypt and recover multiple fields using the same DEK', async () => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);

            const encryptedEmail = await envelopeEncryption.encryptField(
                firstUserId, emailField, email, wrappedKey
            );

            const encryptedIdentifier = await envelopeEncryption.encryptField(
                firstUserId, academicIdentifierField, academicIdentifier, wrappedKey
            );

            const decryptedEmail = await envelopeEncryption.decryptField(
                firstUserId, emailField, encryptedEmail, wrappedKey
            );

            const decryptedIdentifier = await envelopeEncryption.decryptField(
                firstUserId, academicIdentifierField, encryptedIdentifier, wrappedKey
            );

            expect(decryptedEmail.equals(email)).toBe(true);
            expect(decryptedIdentifier.equals(academicIdentifier)).toBe(true);
        });

        it('should encrypt and recover empty field data', async () => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);
            const emptyData = Buffer.alloc(0);

            const encryptedData = await envelopeEncryption.encryptField(
                firstUserId, emailField, emptyData, wrappedKey
            );

            const decryptedData = await envelopeEncryption.decryptField(
                firstUserId, emailField, encryptedData, wrappedKey
            );

            expect(decryptedData.length).toBe(0);
            expect(decryptedData.equals(emptyData)).toBe(true);
        });
    });

    describe('User and field isolation', () => {

        it('should reject encryption using another user wrapped DEK', async () => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);

            await expect(envelopeEncryption.encryptField(
                secondUserId, emailField, email, wrappedKey
            )).rejects.toThrow();
        });

        it('should reject decryption using another user wrapped DEK', async () => {
            const firstWrappedKey = await envelopeEncryption.createUserKey(firstUserId);
            const secondWrappedKey = await envelopeEncryption.createUserKey(secondUserId);

            const encryptedEmail = await envelopeEncryption.encryptField(
                firstUserId, emailField, email, firstWrappedKey
            );

            await expect(envelopeEncryption.decryptField(
                firstUserId, emailField, encryptedEmail, secondWrappedKey
            )).rejects.toThrow();
        });

        it('should reject moving encrypted data to another user', async () => {
            const firstWrappedKey = await envelopeEncryption.createUserKey(firstUserId);
            const secondWrappedKey = await envelopeEncryption.createUserKey(secondUserId);

            const encryptedEmail = await envelopeEncryption.encryptField(
                firstUserId, emailField, email, firstWrappedKey
            );

            await expect(envelopeEncryption.decryptField(
                secondUserId, emailField, encryptedEmail, secondWrappedKey
            )).rejects.toThrow();
        });

        it('should reject moving encrypted data to another field', async () => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);

            const encryptedEmail = await envelopeEncryption.encryptField(
                firstUserId, emailField, email, wrappedKey
            );

            await expect(envelopeEncryption.decryptField(
                firstUserId, academicIdentifierField, encryptedEmail, wrappedKey
            )).rejects.toThrow();
        });
    });

    describe('Context validation', () => {

        const invalidFields = [
            {
                description: 'empty',
                field: '' as EncryptedField,
                expectedError: 'Invalid encryption context'
            },
            {
                description: 'whitespace-only',
                field: '   ' as EncryptedField,
                expectedError: 'Invalid encryption context'
            },
            {
                description: 'unsupported',
                field: 'emial' as EncryptedField,
                expectedError: 'Unsupported encrypted field'
            }
        ];

        it.each(invalidFields)('should reject encryption with a field name that is $description', async ({field, expectedError}) => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);

            await expect(envelopeEncryption.encryptField(
                firstUserId, field, email, wrappedKey
            )).rejects.toThrow(expectedError);
        });

        it.each(invalidFields)('should reject decryption with a field name that is $description', async ({field, expectedError}) => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);

            const encryptedEmail = await envelopeEncryption.encryptField(
                firstUserId, emailField, email, wrappedKey
            );

            await expect(envelopeEncryption.decryptField(
                firstUserId, field, encryptedEmail, wrappedKey
            )).rejects.toThrow(expectedError);
        });
    });

    describe('Data integrity', () => {

        it('should reject tampered encrypted field data', async () => {
            const wrappedKey = await envelopeEncryption.createUserKey(firstUserId);

            const encryptedEmail = await envelopeEncryption.encryptField(
                firstUserId, emailField, email, wrappedKey
            );

            const tampered = Buffer.from(encryptedEmail);
            const lastIndex = tampered.length - 1;

            tampered.writeUInt8(tampered.readUInt8(lastIndex) ^ 1, lastIndex);

            await expect(envelopeEncryption.decryptField(
                firstUserId, emailField, tampered, wrappedKey
            )).rejects.toThrow();
        });
    });

    describe('Plaintext key clearing', () => {

        let dataKey: Buffer;
        let wrappedKey: WrappedKey;

        let mockProvider: ReturnType<typeof createMockProvider>;
        let service: EnvelopeEncryption;

        const operationCases = [
            {description: 'successful', shouldFail: false},
            {description: 'failed', shouldFail: true}
        ];

        // Creates a mock provider that exposes the plaintext key buffer
        function createMockProvider() {
            return {
                wrapKey: vi.fn<EncryptionKeyProvider['wrapKey']>(),
                unwrapKey: vi.fn<EncryptionKeyProvider['unwrapKey']>()
            };
        }

        // Creates independent mock objects and key material before each test
        beforeEach(() => {
            dataKey = Buffer.alloc(32, 1);

            wrappedKey = {
                keyId: 'kek-1',
                encryptedKey: Buffer.from('mock-wrapped-key')
            };

            mockProvider = createMockProvider();
            service = new EnvelopeEncryption(mockProvider);
        });

        it.each(operationCases)('should clear the plaintext DEK after a $description wrapping operation', async ({shouldFail}) => {
            let capturedKey: Buffer | undefined;

            mockProvider.wrapKey.mockImplementation(async (key) => {
                capturedKey = key;

                if (shouldFail) {
                    throw new Error('Key wrapping failed');
                }

                return wrappedKey;
            });

            if (shouldFail) {
                await expect(service.createUserKey(firstUserId))
                    .rejects.toThrow('Key wrapping failed');
            } else {
                expect(await service.createUserKey(firstUserId)).toEqual(wrappedKey);
            }

            expect(mockProvider.wrapKey).toHaveBeenCalledTimes(1);
            expect(capturedKey).toEqual(Buffer.alloc(32));
        });

        it.each(operationCases)('should clear the plaintext DEK after a $description field encryption', async ({shouldFail}) => {
            if (shouldFail) {
                dataKey = Buffer.alloc(16, 1);
            }

            mockProvider.unwrapKey.mockResolvedValue(dataKey);

            if (shouldFail) {
                await expect(service.encryptField(firstUserId, emailField, email, wrappedKey))
                    .rejects.toThrow('Invalid cryptographic key length');
            } else {
                const encryptedEmail = await service.encryptField(
                    firstUserId, emailField, email, wrappedKey
                );

                expect(encryptedEmail.length).toBeGreaterThan(email.length);
            }

            expect(mockProvider.unwrapKey).toHaveBeenCalledTimes(1);
            expect(dataKey).toEqual(Buffer.alloc(dataKey.length));
        });

        it.each(operationCases)('should clear the plaintext DEK after a $description field decryption', async ({shouldFail}) => {
            const fieldContext = createExpectedFieldContext(firstUserId, emailField);
            const encryptedEmail = encrypt(email, dataKey, fieldContext);

            if (shouldFail) {
                const lastIndex = encryptedEmail.length - 1;

                encryptedEmail.writeUInt8(encryptedEmail.readUInt8(lastIndex) ^ 1, lastIndex);
            }

            mockProvider.unwrapKey.mockResolvedValue(dataKey);

            if (shouldFail) {
                await expect(service.decryptField(firstUserId, emailField, encryptedEmail, wrappedKey))
                    .rejects.toThrow();
            } else {
                const decryptedEmail = await service.decryptField(
                    firstUserId, emailField, encryptedEmail, wrappedKey
                );

                expect(decryptedEmail.equals(email)).toBe(true);
            }

            expect(mockProvider.unwrapKey).toHaveBeenCalledTimes(1);
            expect(dataKey).toEqual(Buffer.alloc(32));
        });
    });
});